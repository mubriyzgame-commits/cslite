'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const CS = require('./public/shared.js');
const { WEAPONS, BOXES, C, rayAABB, spawnPoint } = CS;

const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon' };

const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  if (url === '/health') return res.end('ok');
  const f = path.normalize(path.join(PUB, url === '/' ? 'index.html' : url));
  if (!f.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, data) => {
    if (e) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 8192 });
const players = new Map();
const lobbies = new Map();
const rid = () => Math.random().toString(36).slice(2, 8);
const r2 = (n) => Math.round(n * 100) / 100;
const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
const num = (n) => typeof n === 'number' && isFinite(n);

// ---------- yardımçılar ----------
function newLoadout(p) {
  const w = WEAPONS[p.team === 'T' ? 'glock' : 'usp'];
  p.weapons = { primary: null, secondary: { id: w.id, mag: w.mag, res: w.res }, knife: { id: 'knife', mag: 0, res: 0 } };
  p.slot = 'secondary';
  p.reloadUntil = 0;
}
function broadcast(L, o) { const s = JSON.stringify(o); for (const p of L.players.values()) if (p.ws.readyState === 1) p.ws.send(s); }
function teamCount(L, team) { let n = 0; for (const p of L.players.values()) if (p.team === team) n++; return n; }

function lobbyList() {
  return [...lobbies.values()].map((L) => ({
    id: L.id, name: L.name, n: L.players.size, max: L.max, state: L.state, rounds: L.roundsToWin,
    host: L.players.get(L.host)?.name || '',
  }));
}
function broadcastLobbies() {
  const s = JSON.stringify({ t: 'lobbies', list: lobbyList() });
  for (const p of players.values()) if (!p.lobby && p.ws.readyState === 1) p.ws.send(s);
}
function roomInfo(L) {
  return {
    id: L.id, name: L.name, max: L.max, rounds: L.roundsToWin, host: L.host, state: L.state,
    players: [...L.players.values()].map((p) => ({ id: p.id, name: p.name, team: p.team, k: p.kills, d: p.deaths })),
  };
}
function broadcastRoom(L) { broadcast(L, { t: 'room', room: roomInfo(L) }); }

function sendMe(p) {
  send(p.ws, {
    t: 'me', hp: p.hp, armor: p.armor, money: p.money, alive: p.alive, slot: p.slot, team: p.team,
    reloading: !!p.reloadUntil, w: p.weapons,
  });
}

// ---------- lobbi əməliyyatları ----------
function newPlayerState(p) {
  p.hp = 100; p.armor = 0; p.money = C.START_MONEY; p.alive = false; p.kills = 0; p.deaths = 0;
  newLoadout(p);
}
function joinLobby(p, L) {
  leave(p);
  const cap = Math.ceil(L.max / 2);
  const nT = teamCount(L, 'T'), nC = teamCount(L, 'CT');
  p.team = nT <= nC ? (nT < cap ? 'T' : 'CT') : (nC < cap ? 'CT' : 'T');
  p.lobby = L; L.players.set(p.id, p);
  newPlayerState(p);
  send(p.ws, { t: 'room', room: roomInfo(L) });
  if (L.state === 'playing') {
    send(p.ws, { t: 'drops', list: [...(L.drops || new Map()).values()] });
    send(p.ws, { t: 'match', rounds: L.roundsToWin });
    send(p.ws, { t: 'phase', phase: L.phase, dur: Math.max(0, (L.phaseEnd - Date.now()) / 1000), round: L.round, score: L.score, practice: L.practice, late: true });
    sendMe(p);
  }
  broadcastRoom(L); broadcastLobbies();
}
function leave(p) {
  const L = p.lobby;
  if (!L) return;
  L.players.delete(p.id);
  p.lobby = null; p.team = null; p.alive = false;
  send(p.ws, { t: 'left' });
  if (L.players.size === 0) { lobbies.delete(L.id); }
  else {
    if (L.host === p.id) L.host = L.players.keys().next().value;
    broadcastRoom(L);
    if (L.state === 'playing') checkEnd(L);
  }
  broadcastLobbies();
}

function startMatch(L) {
  L.state = 'playing'; L.round = 0; L.score = { T: 0, CT: 0 }; L.loss = { T: 0, CT: 0 }; L.matchOver = null;
  for (const p of L.players.values()) { p.kills = 0; p.deaths = 0; p.alive = false; p.money = C.START_MONEY; }
  broadcast(L, { t: 'match', rounds: L.roundsToWin });
  startRound(L);
  broadcastLobbies();
}

function startRound(L) {
  L.drops = new Map();
  broadcast(L, { t: 'drops', list: [] });
  L.round++;
  L.phase = 'freeze'; L.phaseEnd = Date.now() + C.FREEZE * 1000; L.liveStart = 0;
  const idx = { T: 0, CT: 0 };
  L.practice = teamCount(L, 'T') === 0 || teamCount(L, 'CT') === 0;
  for (const p of L.players.values()) {
    if (L.round === 1 || !p.alive) { newLoadout(p); p.armor = 0; }
    p.alive = true; p.hp = 100; p.reloadUntil = 0;
    if (!p.weapons[p.slot]) p.slot = 'secondary';
    const sp = spawnPoint(p.team, idx[p.team]++);
    p.pos = [sp.x, 0, sp.z]; p.yaw = sp.yaw; p.pitch = 0;
    send(p.ws, { t: 'spawn', p: p.pos, yaw: p.yaw });
    sendMe(p);
  }
  broadcast(L, { t: 'phase', phase: 'freeze', dur: C.FREEZE, round: L.round, score: L.score, practice: L.practice });
}

function endRound(L, winner, reason) {
  if (L.phase !== 'live') return;
  L.phase = 'end'; L.phaseEnd = Date.now() + C.END_TIME * 1000;
  if (winner) {
    L.score[winner]++;
    const loser = winner === 'T' ? 'CT' : 'T';
    L.loss[winner] = 0; L.loss[loser] = Math.min(L.loss[loser] + 1, 4);
    for (const p of L.players.values()) {
      const gain = p.team === winner ? C.WIN_MONEY : Math.min(C.LOSS_MAX, C.LOSS_BASE + C.LOSS_STEP * (L.loss[loser] - 1));
      p.money = Math.min(C.MAX_MONEY, p.money + gain);
    }
    if (L.score[winner] >= L.roundsToWin) L.matchOver = winner;
  }
  broadcast(L, { t: 'roundend', winner, reason, score: L.score, matchOver: L.matchOver });
  for (const p of L.players.values()) sendMe(p);
}

function finishMatch(L) {
  L.state = 'waiting'; L.phase = null;
  for (const p of L.players.values()) { p.alive = false; }
  broadcast(L, { t: 'toRoom' });
  broadcastRoom(L); broadcastLobbies();
}

function checkEnd(L) {
  if (L.state !== 'playing' || L.phase !== 'live' || L.practice) return;
  let aT = 0, aC = 0;
  for (const p of L.players.values()) if (p.alive) { if (p.team === 'T') aT++; else aC++; }
  if (aT === 0 && aC === 0) endRound(L, 'CT', 'Hamı məhv oldu');
  else if (aT === 0) endRound(L, 'CT', 'Terrorçular məhv edildi');
  else if (aC === 0) endRound(L, 'T', 'Əks-terrorçular məhv edildi');
}

// ---------- döyüş ----------
function trace(o, d, range, L, shooter) {
  let tw = range;
  for (const b of BOXES) { const t = rayAABB(o, d, b.min, b.max, tw); if (t >= 0 && t < tw) tw = t; }
  if (d[1] < 0) { const t = -o[1] / d[1]; if (t > 0 && t < tw) tw = t; }
  let bt = tw, best = null;
  for (const v of L.players.values()) {
    if (v === shooter || !v.alive || v.team === shooter.team) continue;
    const [px, py, pz] = v.pos;
    const tb = rayAABB(o, d, [px - 0.4, py, pz - 0.4], [px + 0.4, py + 1.42, pz + 0.4], bt);
    const th = rayAABB(o, d, [px - 0.27, py + 1.42, pz - 0.27], [px + 0.27, py + 1.84, pz + 0.27], bt);
    if (th >= 0 && (tb < 0 || th <= tb)) { if (th < bt) { bt = th; best = { v, hs: true }; } }
    else if (tb >= 0 && tb < bt) { bt = tb; best = { v, hs: false }; }
  }
  return { t: bt, hit: best, wall: !best && bt < range };
}

function applyDamage(L, a, v, raw, hs, w) {
  let dmg = raw;
  if (v.armor > 0) { const ab = Math.min(v.armor, dmg * 0.5); v.armor -= ab; dmg -= ab; }
  dmg = Math.max(1, Math.round(dmg));
  v.hp -= dmg;
  send(v.ws, { t: 'dmg', from: [r2(a.pos[0]), r2(a.pos[2])], hp: Math.max(v.hp, 0), armor: Math.round(v.armor) });
  if (v.hp > 0) return false;
  v.hp = 0; v.alive = false; v.deaths++; v.reloadUntil = 0; a.kills++;
  a.money = Math.min(C.MAX_MONEY, a.money + w.kill);
  broadcast(L, { t: 'kill', k: a.name, kt: a.team, v: v.name, vt: v.team, w: w.id, hs });
  sendMe(v); sendMe(a);
  return true;
}

function onShoot(p, m) {
  const L = p.lobby;
  if (!L || L.state !== 'playing' || L.phase !== 'live' || !p.alive || p.reloadUntil) return;
  const cur = p.weapons[p.slot]; if (!cur) return;
  const w = WEAPONS[cur.id], now = Date.now();
  if (now - p.lastShot < (1000 / w.rate) * 0.8) { sendMe(p); return; }
  if (w.cat !== 'knife') { if (cur.mag <= 0) { sendMe(p); return; } cur.mag--; }
  p.lastShot = now;
  if (!Array.isArray(m.dirs)) return;
  const eye = [p.pos[0], p.pos[1] + C.EYE, p.pos[2]];
  const tos = []; let anyHit = false, anyKill = false, anyHs = false;
  for (const d0 of m.dirs.slice(0, w.pellets)) {
    if (!Array.isArray(d0) || d0.length !== 3 || !d0.every(num)) continue;
    const len = Math.hypot(d0[0], d0[1], d0[2]); if (len < 0.01) continue;
    const d = [d0[0] / len, d0[1] / len, d0[2] / len];
    const r = trace(eye, d, w.range, L, p);
    const end = [r2(eye[0] + d[0] * r.t), r2(eye[1] + d[1] * r.t), r2(eye[2] + d[2] * r.t)];
    if (r.hit && r.hit.v.alive) {
      anyHit = true; if (r.hit.hs) anyHs = true;
      if (applyDamage(L, p, r.hit.v, w.dmg * (r.hit.hs ? w.hs : 1), r.hit.hs, w)) anyKill = true;
      tos.push([...end, 'p']);
    } else tos.push([...end, r.wall ? 'w' : 'n']);
  }
  if (!tos.length) return;
  broadcast(L, { t: 'shot', id: p.id, w: w.id, from: eye.map(r2), tos });
  if (anyHit) send(p.ws, { t: 'hit', hs: anyHs, kill: anyKill });
  if (anyKill) checkEnd(L);
}

function onReload(p) {
  const L = p.lobby; if (!L || L.state !== 'playing' || !p.alive || p.reloadUntil) return;
  const cur = p.weapons[p.slot]; if (!cur) return;
  const w = WEAPONS[cur.id];
  if (w.cat === 'knife' || cur.mag >= w.mag || cur.res <= 0) return;
  p.reloadUntil = Date.now() + w.reload * 1000; p.reloadSlot = p.slot;
  sendMe(p);
}
function finishReload(p) {
  const cur = p.weapons[p.reloadSlot];
  if (cur && p.slot === p.reloadSlot) {
    const w = WEAPONS[cur.id]; const take = Math.min(w.mag - cur.mag, cur.res);
    cur.mag += take; cur.res -= take;
  }
  p.reloadUntil = 0; sendMe(p);
}

function onBuy(p, id) {
  const L = p.lobby;
  if (!L || L.state !== 'playing' || !p.alive) return;
  const now = Date.now();
  const canBuy = L.phase === 'freeze' || (L.phase === 'live' && now - L.liveStart < C.BUY_TIME * 1000);
  const inZone = p.team === 'T' ? p.pos[2] >= 29 : p.pos[2] <= -29;
  if (!canBuy || !inZone) return;
  if (id === 'kevlar') {
    if (p.armor >= 100 || p.money < C.KEVLAR) return;
    p.money -= C.KEVLAR; p.armor = 100; return sendMe(p);
  }
  const w = WEAPONS[id];
  if (!w || w.cat === 'knife' || p.money < w.price) return;
  if (p.weapons[w.slot] && p.weapons[w.slot].id === id) return;
  p.money -= w.price;
  p.weapons[w.slot] = { id: w.id, mag: w.mag, res: w.res };
  p.slot = w.slot; p.reloadUntil = 0;
  sendMe(p);
}

// Dropped inventory items live for the current round.
function publishDrops(L) {
  broadcast(L, { t: 'drops', list: [...L.drops.values()] });
}
function onDrop(p) {
  const L = p.lobby;
  if (!L || L.phase !== 'live' || !p.alive || p.slot === 'knife') return;
  const item = p.weapons[p.slot];
  if (!item || !L.drops) return;
  const [x, y, z] = p.pos;
  let floor = 0;
  for (const b of BOXES) {
    if (x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2] && b.max[1] <= y + .15)
      floor = Math.max(floor, b.max[1]);
  }
  let id; do { id = rid(); } while (L.drops.has(id));
  L.drops.set(id, { id, item: { ...item }, pos: [r2(x), r2(floor), r2(z)] });
  p.weapons[p.slot] = null;
  p.slot = p.weapons.primary ? 'primary' : p.weapons.secondary ? 'secondary' : 'knife';
  p.reloadUntil = 0;
  sendMe(p); publishDrops(L);
}
function onPickup(p) {
  const L = p.lobby;
  if (!L || L.phase !== 'live' || !p.alive || !L.drops) return;
  let best = null, dist = 2.2;
  for (const d of L.drops.values()) {
    const w = WEAPONS[d.item.id];
    if (!w || p.weapons[w.slot]) continue;
    const n = Math.hypot(p.pos[0]-d.pos[0], p.pos[1]-d.pos[1], p.pos[2]-d.pos[2]);
    if (n < dist) { best = d; dist = n; }
  }
  if (!best) return;
  const slot = WEAPONS[best.item.id].slot;
  p.weapons[slot] = { ...best.item }; p.slot = slot; p.reloadUntil = 0;
  L.drops.delete(best.id); sendMe(p); publishDrops(L);
}

// ---------- mesaj idarəsi ----------
function handle(p, m) {
  switch (m.t) {
    case 'hello': {
      const n = String(m.name || '').replace(/[<>]/g, '').trim().slice(0, 16);
      if (n) p.name = n;
      if (p.lobby) broadcastRoom(p.lobby);
      send(p.ws, { t: 'lobbies', list: lobbyList() });
      break;
    }
    case 'create': {
      const max = Math.min(10, Math.max(2, parseInt(m.max, 10) || 10));
      const rounds = [3, 5, 8, 13].includes(m.rounds) ? m.rounds : 5;
      const name = String(m.name || '').replace(/[<>]/g, '').trim().slice(0, 24) || (p.name + ' lobbisi');
      const L = { id: rid(), name, max, roundsToWin: rounds, host: p.id, state: 'waiting', players: new Map(), phase: null, round: 0, score: { T: 0, CT: 0 }, loss: { T: 0, CT: 0 } };
      lobbies.set(L.id, L);
      joinLobby(p, L);
      break;
    }
    case 'join': {
      const L = lobbies.get(m.id);
      if (!L) return send(p.ws, { t: 'err', msg: 'Lobbi tapılmadı' });
      if (L.players.size >= L.max) return send(p.ws, { t: 'err', msg: 'Lobbi doludur' });
      joinLobby(p, L);
      break;
    }
    case 'leave': leave(p); break;
    case 'team': {
      const L = p.lobby;
      if (!L || L.state !== 'waiting' || (m.team !== 'T' && m.team !== 'CT')) return;
      if (p.team !== m.team && teamCount(L, m.team) >= Math.ceil(L.max / 2)) return send(p.ws, { t: 'err', msg: 'Bu komanda doludur' });
      p.team = m.team; newLoadout(p);
      broadcastRoom(L);
      break;
    }
    case 'start': {
      const L = p.lobby;
      if (!L || L.host !== p.id || L.state !== 'waiting') return;
      startMatch(L);
      break;
    }
    case 'st': {
      if (!p.lobby || !p.alive || p.lobby.phase === 'freeze') return;
      if (!Array.isArray(m.p) || m.p.length !== 3 || !m.p.every(num) || !num(m.yaw) || !num(m.pitch)) return;
      p.pos = [Math.max(-40, Math.min(40, m.p[0])), Math.max(0, Math.min(30, m.p[1])), Math.max(-40, Math.min(40, m.p[2]))];
      p.yaw = m.yaw; p.pitch = Math.max(-1.6, Math.min(1.6, m.pitch));
      break;
    }
    case 'shoot': onShoot(p, m); break;
    case 'reload': onReload(p); break;
    case 'slot': {
      if (!p.lobby || !p.alive || !p.weapons[m.s] || p.slot === m.s) return;
      p.slot = m.s; p.reloadUntil = 0; sendMe(p);
      break;
    }
    case 'drop': onDrop(p); break;
    case 'pickup': onPickup(p); break;
    case 'buy': onBuy(p, String(m.id)); break;
  }
}

wss.on('connection', (ws) => {
  const p = {
    id: rid(), ws, name: 'Oyunçu' + Math.floor(Math.random() * 900 + 100), lobby: null, team: null,
    pos: [0, 0, 0], yaw: 0, pitch: 0, hp: 100, armor: 0, money: 0, alive: false, kills: 0, deaths: 0,
    weapons: null, slot: 'secondary', lastShot: 0, reloadUntil: 0, reloadSlot: null, msgs: 0,
  };
  players.set(p.id, p);
  send(ws, { t: 'welcome', id: p.id, name: p.name });
  send(ws, { t: 'lobbies', list: lobbyList() });
  ws.on('message', (raw) => {
    if (++p.msgs > 200) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    try { handle(p, m); } catch (e) { console.error('handle error', e); }
  });
  ws.on('close', () => { leave(p); players.delete(p.id); });
  ws.on('error', () => {});
});
setInterval(() => { for (const p of players.values()) p.msgs = 0; }, 1000);

// ---------- oyun dövrü (20 Hz) ----------
setInterval(() => {
  const now = Date.now();
  for (const L of lobbies.values()) {
    if (L.state !== 'playing') continue;
    if (L.phase === 'freeze' && now >= L.phaseEnd) {
      L.phase = 'live'; L.liveStart = now; L.phaseEnd = now + C.ROUND_TIME * 1000;
      broadcast(L, { t: 'phase', phase: 'live', dur: C.ROUND_TIME, round: L.round, score: L.score, practice: L.practice });
    } else if (L.phase === 'live' && now >= L.phaseEnd) {
      endRound(L, L.practice ? null : 'CT', 'Vaxt bitdi');
    } else if (L.phase === 'end' && now >= L.phaseEnd) {
      if (L.matchOver) finishMatch(L); else startRound(L);
      continue;
    }
    for (const p of L.players.values()) if (p.reloadUntil && now >= p.reloadUntil) finishReload(p);
    const snap = [];
    for (const p of L.players.values()) {
      if (!p.pos) continue;
      const cur = p.weapons[p.slot];
      snap.push([p.id, r2(p.pos[0]), r2(p.pos[1]), r2(p.pos[2]), r2(p.yaw), r2(p.pitch), p.hp, p.alive ? 1 : 0, cur ? cur.id : null, p.kills, p.deaths]);
    }
    broadcast(L, { t: 'snap', p: snap });
  }
}, 50);

server.listen(PORT, () => console.log('CS Online http://localhost:' + PORT));
