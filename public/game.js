(() => {
'use strict';
const { WEAPONS, CATS, BOXES, C } = CS;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ======================= ŞƏBƏKƏ / VƏZİYYƏT =======================
let ws, myId = null;
let room = null, lobbies = [], inMatch = false;
const me = { hp: 100, armor: 0, money: 0, alive: false, slot: 'secondary', reloading: false, team: 'T', w: {} };
let phase = 'none', phaseEndAt = 0, liveStartAt = 0, roundNo = 0, score = { T: 0, CT: 0 }, practice = false;
const snap = new Map();   // id -> {x,y,z,yaw,pitch,hp,alive,wid,k,d}
let reloadStart = 0;

const nameIn = $('nameIn');
nameIn.value = localStorage.getItem('cs_name') || '';
$('sens').value = localStorage.getItem('cs_sens') || '4';
$('sens').oninput = () => localStorage.setItem('cs_sens', $('sens').value);
const sens = () => parseFloat($('sens').value) * 0.00055;

function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
function toast(msg) { const e = $('err'); e.textContent = msg; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (e.style.display = 'none'), 2500); }
function screen(n) { for (const s of ['menu', 'room', 'game']) $(s).classList.toggle('on', s === n); }

function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => { if (nameIn.value.trim()) send({ t: 'hello', name: nameIn.value.trim() }); };
  ws.onmessage = (e) => handle(JSON.parse(e.data));
  ws.onclose = () => { $('conn').style.display = 'flex'; };
}
nameIn.onchange = () => { localStorage.setItem('cs_name', nameIn.value.trim()); send({ t: 'hello', name: nameIn.value.trim() }); };
$('btnCreate').onclick = () => {
  if (nameIn.value.trim()) send({ t: 'hello', name: nameIn.value.trim() });
  send({ t: 'create', name: $('lName').value, max: +$('lMax').value, rounds: +$('lRounds').value });
};
$('joinT').onclick = () => send({ t: 'team', team: 'T' });
$('joinCT').onclick = () => send({ t: 'team', team: 'CT' });
$('btnStart').onclick = () => send({ t: 'start' });
$('btnLeave').onclick = () => send({ t: 'leave' });
$('btnQuit').onclick = () => { quitMatch(); send({ t: 'leave' }); };

function handle(m) {
  switch (m.t) {
    case 'welcome': myId = m.id; if (!nameIn.value) nameIn.value = m.name; break;
    case 'lobbies': lobbies = m.list; renderLobbies(); break;
    case 'room': room = m.room; if (!inMatch) { screen('room'); renderRoom(); } else if (!$('score').style.display || $('score').style.display === 'block') renderScore(); break;
    case 'left': room = null; quitMatch(); screen('menu'); renderLobbies(); break;
    case 'err': toast(m.msg); break;
    case 'match': startMatchUI(); break;
    case 'toRoom': quitMatch(); screen('room'); renderRoom(); break;
    case 'phase':
      phase = m.phase; roundNo = m.round; score = m.score; practice = m.practice;
      phaseEndAt = performance.now() + m.dur * 1000;
      if (phase === 'live') liveStartAt = performance.now() - (m.late ? 0 : 0);
      if (phase === 'freeze') { banner(practice ? 'Məşq rejimi – rəqib komanda boşdur' : 'Raund ' + roundNo, 2500); keys = {}; }
      updateHud(); break;
    case 'spawn': P.x = m.p[0]; P.y = m.p[1]; P.z = m.p[2]; P.vx = P.vz = P.vy = 0; P.yaw = m.yaw; P.pitch = 0; punch = 0; zoom = 0; break;
    case 'me': {
      const wasRel = me.reloading;
      Object.assign(me, { hp: m.hp, armor: m.armor, money: m.money, alive: m.alive, slot: m.slot, reloading: m.reloading, team: m.team, w: m.w });
      if (me.reloading && !wasRel && !reloadStart) reloadStart = performance.now();
      if (!me.reloading) reloadStart = 0;
      refreshGun(); updateHud(); if (buyOpen) renderBuy(); break;
    }
    case 'dmg': me.hp = m.hp; me.armor = m.armor; flashVig(); sfx('hurt'); updateHud(); break;
    case 'hit': { const h = $('hit'); h.className = m.hs ? 'hs' : ''; h.style.opacity = 1; setTimeout(() => (h.style.opacity = 0), 120); sfx(m.kill ? 'kill' : 'tick'); break; }
    case 'kill': addKill(m); break;
    case 'roundend': {
      score = m.score; updateHud();
      if (m.winner) banner((m.winner === 'T' ? 'Terrorçular' : 'Əks-terrorçular') + ' raundu qazandı\n' + m.reason, 4000);
      else banner('Raund bitdi', 3000);
      if (m.matchOver) setTimeout(() => banner((m.matchOver === 'T' ? 'TERRORÇULAR' : 'ƏKS-TERRORÇULAR') + ' MATÇI QAZANDI!', 5000), 800);
      break;
    }
    case 'snap': {
      for (const a of m.p) snap.set(a[0], { x: a[1], y: a[2], z: a[3], yaw: a[4], pitch: a[5], hp: a[6], alive: !!a[7], wid: a[8], k: a[9], d: a[10] });
      break;
    }
    case 'drops': dropList = m.list || []; syncDrops(); break;
    case 'shot': onShot(m); break;
  }
}

// ======================= MENYU / OTAQ =======================
function renderLobbies() {
  const box = $('lobbyList'); box.innerHTML = '';
  if (!lobbies.length) { box.innerHTML = '<div class="empty">Hələ lobbi yoxdur. Yeni lobbi yarat!</div>'; return; }
  for (const L of lobbies) {
    const d = document.createElement('div'); d.className = 'lobby';
    const info = document.createElement('div');
    const b = document.createElement('b'); b.textContent = L.name;
    const s = document.createElement('span'); s.textContent = `${L.n}/${L.max} oyunçu · ${L.rounds} raund · ${L.state === 'playing' ? 'oyun gedir' : 'gözləyir'} · ${L.host}`;
    info.append(b, s);
    const btn = document.createElement('button'); btn.textContent = 'Qoşul'; btn.disabled = L.n >= L.max;
    btn.onclick = () => { if (nameIn.value.trim()) send({ t: 'hello', name: nameIn.value.trim() }); send({ t: 'join', id: L.id }); };
    d.append(info, btn); box.append(d);
  }
}
function renderRoom() {
  if (!room) return;
  $('roomTitle').textContent = room.name;
  $('roomInfo').textContent = `${room.players.length}/${room.max} oyunçu · ${room.rounds} raund qazanan qalib`;
  for (const t of ['T', 'CT']) {
    const box = $('list' + t); box.innerHTML = '';
    const arr = room.players.filter((p) => p.team === t);
    $('cnt' + t).textContent = `(${arr.length}/${Math.ceil(room.max / 2)})`;
    for (const p of arr) {
      const d = document.createElement('div'); d.className = 'pl' + (p.id === myId ? ' me' : '');
      const n = document.createElement('span'); n.textContent = p.name + (p.id === room.host ? ' ★' : '');
      d.append(n); box.append(d);
    }
  }
  const host = room.host === myId;
  $('btnStart').style.display = host ? '' : 'none';
  $('startHint').textContent = host ? 'Rəqib komanda boşdursa, məşq rejimi başlayır. Test üçün 2 pəncərə aç.' : 'Lobbi sahibinin oyunu başlatmasını gözlə...';
}

// ======================= THREE.JS =======================
let renderer, scene, camera, vm, vmGun, vmId = null, flashMesh, flashT = 0;
const remote = new Map();
const dropped = new Map();
let dropList = [];
const fx = [];  // müvəqqəti effektlər
const P = { x: 0, y: 0, z: 33, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: true };
let punch = 0, heat = 0, zoom = 0, kick = 0, raise = 0;
let keys = {}, fireHeld = false, semiReady = true, lastFire = 0, locked = false, buyOpen = false;

function makeTex(base, kind) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); g.scale(2, 2);
  g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  // Subtle variation keeps repeated surfaces from looking flat.
  for (let i = 0; i < 35; i++) {
    const x = Math.random() * 128, y = Math.random() * 128, r = 4 + Math.random() * 18;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, i % 2 ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.10)');
    grad.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = grad;
    g.fillRect(x-r, y-r, r*2, r*2);
  }
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = i % 2 ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.09)';
    g.fillRect(Math.random()*128, Math.random()*128, 1, 1);
  }
  g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1.5;
  if (kind === 'wall') {
    for (let y = 0; y < 128; y += 16) {
      g.beginPath(); g.moveTo(0,y); g.lineTo(128,y); g.stroke();
      for (let x = (y/16)%2 ? 0 : 32; x < 128; x += 64) {
        g.beginPath(); g.moveTo(x,y); g.lineTo(x,y+16); g.stroke();
      }
    }
  } else if (kind === 'crate') {
    g.strokeRect(3,3,122,122);
    for (let y = 32; y < 128; y += 32) { g.beginPath(); g.moveTo(0,y); g.lineTo(128,y); g.stroke(); }
    g.beginPath(); g.moveTo(0,0); g.lineTo(128,128); g.stroke();
  } else {
    g.strokeStyle = kind === 'floor' ? 'rgba(0,0,0,.15)' : 'rgba(255,255,255,.23)';
    g.strokeRect(1,1,126,126);
  }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

function initGame() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, canvas: $('gl') });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x87b4de); scene.fog = new THREE.Fog(0x87b4de, 55, 170);
  camera = new THREE.PerspectiveCamera(75, 1, 0.05, 300); camera.rotation.order = 'YXZ'; scene.add(camera);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8866, 0.9));
  const sun = new THREE.DirectionalLight(0xfff2d0, 0.85);
  sun.position.set(30, 60, 20); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 150 });
  sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0004;
  scene.add(sun);
  const texs = { wall: makeTex('#b9a47c', 'wall'), crate: makeTex('#8a5a2b', 'crate'), plat: makeTex('#7d8590', 'plat') };
  const ft = makeTex('#c9b88c', 'floor'); ft.repeat.set(150, 150);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshLambertMaterial({ map: ft }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  for (const b of BOXES) {
    const w = b.max[0] - b.min[0], h = b.max[1] - b.min[1], d = b.max[2] - b.min[2];
    const tex = texs[b.k].clone(); tex.needsUpdate = true;
    tex.repeat.set(Math.max(1, Math.round(Math.max(w, d) / 2)), Math.max(1, Math.round(h / 2)));
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ map: tex }));
    m.position.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
    m.castShadow = true; m.receiveShadow = true; scene.add(m);
  }
  // birinci şəxs silah qrupu
  vm = new THREE.Group(); camera.add(vm);
  flashMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.18), new THREE.MeshBasicMaterial({ color: 0xffd070, transparent: true, opacity: 0.95, depthTest: false, blending: THREE.AdditiveBlending }));
  flashMesh.visible = false; flashMesh.renderOrder = 10;
  syncDrops();
  addEventListener('resize', resize); resize();
  lastT = performance.now(); requestAnimationFrame(loop);
}
function resize() { if (!renderer) return; renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }

// ---- silah modelləri ----
const PAL = { glock: [0x2b2b2b, 0x444444], usp: [0x3a3a3a, 0x777777], deagle: [0xb4b4b4, 0x888888], mp9: [0x2d2d2d, 0x555555], mp5: [0x2b2b2b, 0x444444], p90: [0x3b3b3b, 0xd8d8d8], galil: [0x4a5a3a, 0x2a2a2a], ak47: [0x2c2c2c, 0x7a4a22], m4a4: [0x222222, 0x3a3a3a], ssg08: [0x4a4a3a, 0x222222], awp: [0x3d5a3d, 0x222222], nova: [0x2a2a2a, 0x6b3f1d], knife: [0xd0d0d0, 0x222222] };
function gunParts(cat, a, b) {
  switch (cat) {
    case 'pistol': return [[0.045, 0.07, 0.22, 0, 0, 0, a], [0.04, 0.045, 0.24, 0, 0.05, 0, b], [0.04, 0.1, 0.06, 0, -0.08, 0.08, a]];
    case 'smg': return [[0.06, 0.1, 0.34, 0, 0, 0, a], [0.025, 0.025, 0.16, 0, 0.01, -0.25, b], [0.035, 0.14, 0.05, 0, -0.11, -0.02, b], [0.04, 0.1, 0.05, 0, -0.09, 0.12, a], [0.04, 0.07, 0.16, 0, 0, 0.25, b]];
    case 'rifle': return [[0.06, 0.11, 0.5, 0, 0, 0, a], [0.07, 0.07, 0.3, 0, -0.005, -0.35, b], [0.022, 0.022, 0.2, 0, 0.01, -0.6, a], [0.04, 0.16, 0.07, 0, -0.13, -0.03, b], [0.04, 0.1, 0.05, 0, -0.09, 0.15, a], [0.05, 0.1, 0.22, 0, -0.01, 0.36, b]];
    case 'sniper': return [[0.06, 0.1, 0.7, 0, 0, 0, a], [0.025, 0.025, 0.5, 0, 0.01, -0.6, a], [0.05, 0.05, 0.28, 0, 0.1, -0.05, 0x111111], [0.05, 0.12, 0.3, 0, -0.01, 0.5, b], [0.035, 0.1, 0.06, 0, -0.09, 0.05, a]];
    case 'shotgun': return [[0.05, 0.08, 0.5, 0, 0, 0, a], [0.04, 0.04, 0.55, 0, 0.03, -0.5, a], [0.06, 0.06, 0.18, 0, -0.03, -0.35, b], [0.05, 0.1, 0.3, 0, -0.01, 0.4, b]];
    default: return [[0.012, 0.05, 0.28, 0, 0, -0.2, a], [0.03, 0.07, 0.015, 0, 0, -0.06, b], [0.03, 0.035, 0.12, 0, 0, 0.03, b]];
  }
}
function buildGun(id) {
  const w = WEAPONS[id], [a, b] = PAL[id], g = new THREE.Group();
  for (const p of gunParts(w.cat, a, b)) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(p[0], p[1], p[2]), new THREE.MeshLambertMaterial({ color: p[6] }));
    m.position.set(p[3], p[4], p[5]); g.add(m);
  }
  return g;
}
const muzzleZ = (id) => ({ pistol: -0.13, smg: -0.34, rifle: -0.72, sniper: -0.88, shotgun: -0.8, knife: -0.4 })[WEAPONS[id].cat];
function curW() { return me.w && me.w[me.slot]; }
function refreshGun() {
  if (!vm) return;
  const cw = curW(); const id = cw ? cw.id : null;
  if (id === vmId) return;
  vmId = id; if (vmGun) vm.remove(vmGun);
  vmGun = null; flashMesh.visible = false;
  if (!id) return;
  vmGun = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.4), new THREE.MeshLambertMaterial({ color: me.team === 'T' ? 0xb5832d : 0x2f5fae }));
  arm.position.set(0.02, -0.1, 0.22); arm.rotation.x = 0.25; vmGun.add(arm);
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.09), new THREE.MeshLambertMaterial({ color: 0xe0b090 }));
  hand.position.set(0, -0.06, 0.06); vmGun.add(hand);
  vmGun.add(buildGun(id));
  flashMesh.position.set(0, 0.02, muzzleZ(id)); vmGun.add(flashMesh);
  vm.add(vmGun); raise = 1; zoom = 0;
}

// ---- uzaq oyunçu modeli ----
function box(w, h, d, c, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: c })); m.position.set(x, y, z); return m; }
function nameSprite(txt, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 8, 256, 48);
  g.fillStyle = color; g.fillText(txt, 128, 44);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
  s.scale.set(1.3, 0.33, 1); s.position.y = 2.15; return s;
}
const playerMaterials = new Map();
const playerSphere = new THREE.SphereGeometry(1, 12, 10);
function playerMat(color) {
  if (!playerMaterials.has(color)) playerMaterials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
  return playerMaterials.get(color);
}
function oval(parent, color, x, y, z, sx, sy, sz) {
  const m = new THREE.Mesh(playerSphere, playerMat(color));
  m.position.set(x,y,z); m.scale.set(sx,sy,sz); m.castShadow = true; parent.add(m); return m;
}
function limb(parent, color, a, b, r1, r2) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const dir = to.clone().sub(from);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, dir.length(), 10), playerMat(color));
  m.position.copy(from).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), dir.normalize());
  m.castShadow = true; parent.add(m);
}
function buildPlayer(team, name, mine) {
  const cloth = team === 'T' ? 0x9b713b : 0x355981;
  const trim = team === 'T' ? 0x644725 : 0x243a55;
  const gear = 0x29323a, boots = 0x20262b, visor = 0x233b49;
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const legL = new THREE.Group(), legR = new THREE.Group();
  legL.position.set(-0.13,0.72,0); legR.position.set(0.13,0.72,0);
  for (const leg of [legL, legR]) {
    limb(leg, cloth, [0,0,0], [0,-0.34,0], .105,.09);
    oval(leg, trim, 0,-.35,-.025,.09,.10,.09);
    limb(leg, trim, [0,-.37,0], [0,-.62,0], .085,.07);
    oval(leg, boots, 0,-.65,-.045,.09,.07,.17);
  }
  body.add(legL, legR);
  oval(body, trim, 0,.76,0,.23,.17,.15);
  oval(body, cloth, 0,1.08,0,.25,.35,.16);
  oval(body, gear, 0,1.12,-.08,.23,.27,.12);
  oval(body, trim, 0,1.13,.13,.19,.24,.10);
  for (const x of [-.13,0,.13]) {
    const pouch = box(.10,.15,.07,trim,x,1.04,-.18);
    pouch.castShadow = true; body.add(pouch);
  }
  oval(body, 0xb88d70, 0,1.55,-.015,.145,.19,.14);
  oval(body, trim, 0,1.69,0,.18,.13,.18);
  oval(body, visor, 0,1.59,-.125,.135,.065,.055);
  const arms = new THREE.Group(); arms.position.set(0,1.32,0); body.add(arms);
  for (const side of [-1,1]) {
    const x = side*.235;
    oval(arms, cloth, x,-.03,0,.105,.12,.11);
    limb(arms, cloth, [x,-.06,0], [x,-.17,-.17], .085,.07);
    limb(arms, trim, [x,-.17,-.17], [side*.12,-.10,-.36], .07,.055);
    oval(arms, gear, side*.12,-.10,-.36,.065,.07,.075);
  }
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.4,20),
    new THREE.MeshBasicMaterial({ color: 0x111820, transparent: true, opacity: .22, depthWrite: false }));
  shadow.rotation.x = -Math.PI/2; shadow.scale.y = .75; shadow.position.y = .018; root.add(shadow);
  if (mine) body.add(nameSprite(name, team === 'T' ? '#f0b24a' : '#6ea8ff'));
  return { root, body, legL, legR, arms, gun: null, gunId: null, x: 0, z: 0, yaw: 0, deadAt: 0, team, name, phase: 0 };
}

// ======================= GİRİŞ =======================
document.addEventListener('keydown', (e) => {
  if (!inMatch) return;
  if (e.code === 'Tab') { e.preventDefault(); $('score').style.display = 'block'; renderScore(); return; }
  if (e.repeat) return;
  keys[e.code] = true;
  if (e.code === 'KeyB') { toggleBuy(); }
  if (e.code === 'KeyR') doReload();
  if (locked && !buyOpen && me.alive && phase === 'live') {
    if (e.code === 'KeyG') send({ t: 'drop' });
    if (e.code === 'KeyE') send({ t: 'pickup' });
  }
  if (e.code === 'Digit1') setSlot('primary'); if (e.code === 'Digit2') setSlot('secondary'); if (e.code === 'Digit3') setSlot('knife');
  if (e.code === 'Space') e.preventDefault();
});
document.addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'Tab') $('score').style.display = 'none'; });
addEventListener('blur', () => { keys = {}; fireHeld = false; });
document.addEventListener('mousedown', (e) => {
  if (!inMatch || !locked) return;
  actx();
  if (e.button === 0) { fireHeld = true; semiReady = true; }
  if (e.button === 2) doZoom();
});
document.addEventListener('mouseup', (e) => { if (e.button === 0) fireHeld = false; });
document.addEventListener('contextmenu', (e) => { if (inMatch) e.preventDefault(); });
document.addEventListener('mousemove', (e) => {
  if (!inMatch || !locked) return;
  const k = sens() * (camera.fov / 75);
  P.yaw -= e.movementX * k; P.pitch = clamp(P.pitch - e.movementY * k, -1.5, 1.5);
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === $('gl');
  if (!locked) { fireHeld = false; keys = {}; }
  updatePause();
});
$('gl').addEventListener('click', () => { if (inMatch && !locked && !buyOpen) { $('gl').requestPointerLock(); actx(); } else if (inMatch && locked && !me.alive) cycleSpec(); });
$('pause').addEventListener('click', (e) => { if (e.target.id === 'pause') { $('gl').requestPointerLock(); actx(); } });
function updatePause() { $('pause').style.display = inMatch && !locked && !buyOpen ? 'flex' : 'none'; }

function setSlot(s) {
  if (!me.alive || !me.w[s] || me.slot === s) return;
  me.slot = s; me.reloading = false; reloadStart = 0; zoom = 0; refreshGun(); updateHud();
  send({ t: 'slot', s });
}
function doReload() {
  const cw = curW(); if (!cw || !me.alive || me.reloading || phase === 'freeze' && false) return;
  const w = WEAPONS[cw.id]; if (w.cat === 'knife' || cw.mag >= w.mag || cw.res <= 0) return;
  me.reloading = true; reloadStart = performance.now(); zoom = 0; sfx('reload'); send({ t: 'reload' });
}
function doZoom() {
  const cw = curW(); if (!cw || !me.alive) return; const w = WEAPONS[cw.id]; if (!w.scope) return;
  zoom = (zoom + 1) % (w.scope + 1); sfx('tick');
}
const FOVS = [75, 40, 15];

// ======================= ATƏŞ =======================
function curSpread(w) {
  const sp = Math.hypot(P.vx, P.vz) / C.SPEED;
  let base = w.spread;
  if (w.scope && zoom === 0) base = w.uspread;
  return base + w.move * clamp(sp, 0, 1.2) + (P.ground ? 0 : w.move * 1.5) + heat;
}
function aimDir(spread) {
  const pitch = P.pitch + punch, cp = Math.cos(pitch);
  const dir = new THREE.Vector3(-Math.sin(P.yaw) * cp, Math.sin(pitch), -Math.cos(P.yaw) * cp);
  if (spread > 0) {
    const right = new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * Math.tan(spread);
    dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
  }
  return dir;
}
function tryFire(now) {
  if (!fireHeld || !me.alive || phase !== 'live' || me.reloading || buyOpen) return;
  const cw = curW(); if (!cw) return;
  const w = WEAPONS[cw.id];
  if (!w.auto && !semiReady) return;
  if (now - lastFire < 1000 / w.rate + 30) return;
  if (w.cat !== 'knife' && cw.mag <= 0) { if (cw.res > 0) doReload(); else if (semiReady) sfx('tick'); semiReady = false; return; }
  lastFire = now; semiReady = false;
  const sp = w.cat === 'knife' ? 0 : curSpread(w);
  const dirs = [];
  for (let i = 0; i < w.pellets; i++) { const d = aimDir(sp); dirs.push([+d.x.toFixed(4), +d.y.toFixed(4), +d.z.toFixed(4)]); }
  send({ t: 'shoot', dirs });
  if (w.cat !== 'knife') cw.mag--;
  sfx('shot', w.cat, 1);
  punch += w.kick; P.yaw += (Math.random() - 0.5) * w.kick * 0.6; heat = Math.min(0.05, heat + w.heat);
  kick = 1; flashT = 0.05;
  if (w.scope) { zoom = 0; }
  updateHud();
}

// ======================= HƏRƏKƏT =======================
const R = C.R, H = C.H;
function overlap(x, y, z) {
  for (const b of BOXES) if (x + R > b.min[0] && x - R < b.max[0] && z + R > b.min[2] && z - R < b.max[2] && y + H > b.min[1] + 0.0005 && y < b.max[1] - 0.0005) return b;
  return null;
}
function movePlayer(dt) {
  const cw = curW(); const w = cw ? WEAPONS[cw.id] : WEAPONS.knife;
  const canMove = me.alive && phase !== 'freeze';
  let fx = canMove ? (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) : 0, sx = canMove ? (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) : 0;
  const len = Math.hypot(fx, sx) || 1; fx /= len; sx /= len;
  let sp = C.SPEED * w.speed * (keys.ShiftLeft ? 0.5 : 1) * (zoom ? 0.7 : 1);
  const wx = (-Math.sin(P.yaw) * fx + Math.cos(P.yaw) * sx) * sp, wz = (-Math.cos(P.yaw) * fx - Math.sin(P.yaw) * sx) * sp;
  const a = Math.min(1, (P.ground ? 16 : 2.5) * dt);
  P.vx += (wx - P.vx) * a; P.vz += (wz - P.vz) * a;
  if (canMove && keys.Space && P.ground) { P.vy = C.JUMP; P.ground = false; }
  let nx = P.x + P.vx * dt; if (nx > -39.6 && nx < 39.6 && !overlap(nx, P.y, P.z)) P.x = nx; else P.vx = 0;
  let nz = P.z + P.vz * dt; if (nz > -39.6 && nz < 39.6 && !overlap(P.x, P.y, nz)) P.z = nz; else P.vz = 0;
  P.vy -= C.GRAVITY * dt;
  let ny = P.y + P.vy * dt, ground = false;
  if (ny <= 0) { ny = 0; P.vy = 0; ground = true; }
  else { const b = overlap(P.x, ny, P.z); if (b) { if (P.vy <= 0) { ny = b.max[1]; ground = true; } else ny = b.min[1] - H; P.vy = 0; } }
  P.y = ny; P.ground = ground;
}

// ======================= ƏSAS DÖVR =======================
let lastT = 0, sendT = 0, specId = null, bobT = 0, sTimer = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (!inMatch) return;
  if (me.alive) {
    movePlayer(dt);
    tryFire(now);
    if (now - sendT > 50) { sendT = now; send({ t: 'st', p: [+P.x.toFixed(3), +P.y.toFixed(3), +P.z.toFixed(3)], yaw: +P.yaw.toFixed(4), pitch: +P.pitch.toFixed(4) }); }
  }
  punch *= Math.pow(0.0025, dt); heat = Math.max(0, heat - 0.06 * dt); kick = Math.max(0, kick - dt * 9); raise = Math.max(0, raise - dt * 5);
  // kamera
  let eye = new THREE.Vector3(P.x, P.y + C.EYE, P.z), yaw = P.yaw, pitch = P.pitch + punch, specMesh = null;
  if (!me.alive) {
    const s = pickSpec();
    if (s && snap.get(s)) { const q = snap.get(s); eye.set(q.x, q.y + C.EYE, q.z); yaw = q.yaw; pitch = q.pitch; specMesh = s; }
  }
  camera.position.copy(eye); camera.rotation.set(pitch, yaw, 0);
  const fovT = me.alive ? FOVS[zoom] : 75; camera.fov += (fovT - camera.fov) * Math.min(1, 18 * dt); camera.updateProjectionMatrix();
  // viewmodel
  const showVm = me.alive && zoom === 0 && vmGun;
  vm.visible = !!showVm;
  $('scope').style.display = me.alive && zoom > 0 ? 'block' : 'none';
  $('cross').style.display = me.alive && zoom === 0 ? 'block' : 'none';
  if (showVm) {
    const spd = Math.hypot(P.vx, P.vz) / C.SPEED; bobT += dt * (6 + spd * 6);
    let rx = 0, ry = 0, py = 0;
    if (me.reloading) { const prog = clamp((now - reloadStart) / (1000 * (WEAPONS[curW().id].reload || 2)), 0, 1); const s = Math.sin(prog * Math.PI); rx = -0.8 * s; py = -0.12 * s; }
    const knife = curW() && WEAPONS[curW().id].cat === 'knife';
    vm.position.set(0.2 + Math.sin(bobT * 0.5) * 0.01 * spd, -0.2 + Math.abs(Math.sin(bobT)) * 0.012 * spd - raise * 0.25 + py, -0.42 + kick * 0.07);
    vm.rotation.set(rx + kick * (knife ? -0.9 : 0.1), 0.04, knife ? kick * 0.8 : 0);
    flashMesh.visible = flashT > 0 && !knife; if (flashMesh.visible) flashMesh.rotation.z = Math.random() * 6;
  }
  flashT = Math.max(0, flashT - dt);
  // crosshair
  const cw = curW();
  if (cw && me.alive) { const w = WEAPONS[cw.id]; const gap = 4 + curSpread(w) * 700; const s = [[0, -gap - 8, 2, 8], [0, gap, 2, 8], [-gap - 8, 0, 8, 2], [gap, 0, 8, 2]]; ['cx1', 'cx2', 'cx3', 'cx4'].forEach((id, i) => { const e = $(id); e.style.left = s[i][0] + 'px'; e.style.top = s[i][1] + 'px'; e.style.width = s[i][2] + 'px'; e.style.height = s[i][3] + 'px'; }); }
  const near = nearbyDrop();
  const hint = $('pickupHint');
  hint.style.display = near ? 'block' : 'none';
  if (near) hint.textContent = 'E · ' + WEAPONS[near.item.id].name + ' götür';
  updateRemote(dt, specMesh);
  updateFx(dt);
  $('spec').style.display = !me.alive ? 'block' : 'none';
  if (!me.alive) { const q = snap.get(specId); $('spec').textContent = q ? 'İzlənilir: ' + (nameOf(specId)) + ' (klik – növbəti)' : 'Raundun bitməsini gözlə...'; }
  sTimer += dt; if (sTimer > 0.25) { sTimer = 0; updateTimer(); if ($('score').style.display === 'block') renderScore(); }
  renderer.render(scene, camera);
}
function nameOf(id) { const p = room && room.players.find((x) => x.id === id); return p ? p.name : '?'; }
function teamOf(id) { const p = room && room.players.find((x) => x.id === id); return p ? p.team : 'T'; }
function pickSpec() {
  const ok = (id) => { const q = snap.get(id); return q && q.alive && id !== myId && teamOf(id) === me.team; };
  if (specId && ok(specId)) return specId;
  specId = null; if (room) for (const p of room.players) if (ok(p.id)) { specId = p.id; break; }
  return specId;
}
function cycleSpec() {
  if (!room) return; const ids = room.players.filter((p) => p.id !== myId && p.team === me.team && snap.get(p.id) && snap.get(p.id).alive).map((p) => p.id);
  if (!ids.length) return; specId = ids[(ids.indexOf(specId) + 1) % ids.length];
}

function removeDropVisual(id) {
  const root = dropped.get(id);
  if (!root) return;
  scene.remove(root);
  root.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  dropped.delete(id);
}
function syncDrops() {
  if (!scene) return;
  const ids = new Set(dropList.map(d => d.id));
  for (const id of dropped.keys()) if (!ids.has(id)) removeDropVisual(id);
  for (const d of dropList) {
    if (dropped.has(d.id) || !WEAPONS[d.item.id]) continue;
    const root = new THREE.Group(), model = buildGun(d.item.id);
    model.rotation.y = Math.PI / 4; root.add(model);
    root.position.set(d.pos[0], d.pos[1] + .12, d.pos[2]);
    root.traverse(o => { if (o.isMesh) o.castShadow = true; });
    scene.add(root); dropped.set(d.id, root);
  }
}
function nearbyDrop() {
  if (!me.alive || phase !== 'live') return null;
  let nearest = null, distance = 2.2;
  for (const d of dropList) {
    const w = WEAPONS[d.item.id];
    if (!w || (me.w && me.w[w.slot])) continue;
    const n = Math.hypot(P.x-d.pos[0], P.y-d.pos[1], P.z-d.pos[2]);
    if (n < distance) { distance = n; nearest = d; }
  }
  return nearest;
}

function updateRemote(dt, specMesh) {
  const seen = new Set();
  for (const [id, q] of snap) {
    if (id === myId || !room) continue;
    const info = room.players.find((p) => p.id === id); if (!info || !info.team) continue;
    seen.add(id);
    let r = remote.get(id);
    if (!r || r.team !== info.team || r.name !== info.name) {
      if (r) scene.remove(r.root);
      r = buildPlayer(info.team, info.name, info.team === me.team); r.x = q.x; r.z = q.z; r.yaw = q.yaw; remote.set(id, r); scene.add(r.root);
    }
    const k = Math.min(1, 14 * dt), dx = q.x - r.x, dz = q.z - r.z;
    const moved = Math.hypot(dx, dz) / Math.max(dt, 0.001);
    r.x += dx * k; r.z += dz * k; r.root.position.set(r.x, q.y, r.z);
    let dy = q.yaw - r.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); r.yaw += dy * k; r.root.rotation.y = r.yaw;
    r.arms.rotation.x = q.pitch;
    r.phase += dt * Math.min(moved, 7) * 1.6; const sw = Math.sin(r.phase) * 0.7 * Math.min(1, moved / 3);
    r.legL.rotation.x = sw; r.legR.rotation.x = -sw;
    if (q.wid !== r.gunId) { if (r.gun) r.arms.remove(r.gun); r.gun = null; r.gunId = q.wid; if (q.wid) { r.gun = buildGun(q.wid); r.gun.position.set(0.2, -0.08, -0.35); r.arms.add(r.gun); } }
    if (!q.alive) { if (!r.deadAt) r.deadAt = performance.now(); r.body.rotation.x = Math.min(Math.PI / 2, r.body.rotation.x + dt * 6); r.root.position.y = q.y + 0.1; r.root.visible = performance.now() - r.deadAt < 5000; r.arms.rotation.x = 0; }
    else { r.deadAt = 0; r.body.rotation.x = 0; r.root.visible = id !== specMesh; }
  }
  for (const [id, r] of remote) if (!seen.has(id)) { scene.remove(r.root); remote.delete(id); }
}

// ======================= EFFEKTLƏR =======================
function onShot(m) {
  const from = new THREE.Vector3(...m.from), w = WEAPONS[m.w];
  const dist = from.distanceTo(camera.position);
  if (m.id !== myId) sfx('shot', w.cat, clamp(1 - dist / 90, 0.05, 1) ** 1.5, from);
  for (const t of m.tos) {
    const to = new THREE.Vector3(t[0], t[1], t[2]);
    if (m.id !== myId && w.cat !== 'knife') {
      const g = new THREE.BufferGeometry().setFromPoints([from.clone().lerp(to, 0.02), to]);
      const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.8 }));
      scene.add(l); fx.push({ o: l, life: 0.07, max: 0.07, line: true });
    }
    if (t[3] !== 'n') {
      const s = new THREE.Mesh(new THREE.SphereGeometry(t[3] === 'p' ? 0.09 : 0.06, 6, 6), new THREE.MeshBasicMaterial({ color: t[3] === 'p' ? 0xcc1111 : 0xd8c9a0, transparent: true }));
      s.position.copy(to); scene.add(s); fx.push({ o: s, life: 0.35, max: 0.35 });
    }
  }
}
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.life -= dt; f.o.material.opacity = Math.max(0, f.life / f.max);
    if (!f.line) f.o.scale.multiplyScalar(1 + dt * 3);
    if (f.life <= 0) { scene.remove(f.o); f.o.geometry.dispose(); f.o.material.dispose(); fx.splice(i, 1); }
  }
}

// ======================= SƏS =======================
let AC = null, noiseBuf = null;
function actx() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } catch (e) { AC = null; } }
  if (AC && AC.state === 'suspended') AC.resume();
}
const SND = { pistol: [3500, 0.45, 0.16], smg: [3000, 0.5, 0.14], rifle: [2400, 0.7, 0.25], sniper: [1500, 1, 0.6], shotgun: [1900, 0.9, 0.4], knife: [6000, 0.12, 0.08] };
function sfx(type, cat, vol, pos) {
  if (!AC) return; const t = AC.currentTime;
  let out = AC.destination;
  if (pos && AC.createStereoPanner) {
    const rel = pos.clone().sub(camera.position); const right = new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
    const p = AC.createStereoPanner(); p.pan.value = clamp(rel.normalize().dot(right), -1, 1); p.connect(AC.destination); out = p;
  }
  const tone = (f0, f1, dur, g, wave) => { const o = AC.createOscillator(), gn = AC.createGain(); o.type = wave || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(gn).connect(out); o.start(t); o.stop(t + dur); };
  if (type === 'shot') {
    const [f, g, d] = SND[cat] || SND.pistol; vol = vol == null ? 1 : vol;
    const s = AC.createBufferSource(); s.buffer = noiseBuf; const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(f, t); lp.frequency.exponentialRampToValueAtTime(250, t + d);
    const gn = AC.createGain(); gn.gain.setValueAtTime(g * vol, t); gn.gain.exponentialRampToValueAtTime(0.001, t + d);
    s.connect(lp).connect(gn).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + d);
    if (cat !== 'knife') tone(150, 40, d, 0.6 * g * vol);
  } else if (type === 'tick') tone(1800, 1200, 0.06, 0.15, 'square');
  else if (type === 'kill') { tone(900, 600, 0.12, 0.2, 'square'); }
  else if (type === 'hurt') tone(200, 70, 0.18, 0.5, 'sawtooth');
  else if (type === 'reload') { tone(700, 500, 0.05, 0.12, 'square'); setTimeout(() => AC && sfx('tick'), 900); }
}

// ======================= HUD =======================
function banner(txt, ms) { const b = $('banner'); b.style.whiteSpace = 'pre-line'; b.textContent = txt; b.style.display = 'block'; clearTimeout(banner.t); banner.t = setTimeout(() => (b.style.display = 'none'), ms); }
function flashVig() { const v = $('vig'); v.style.opacity = 1; clearTimeout(flashVig.t); flashVig.t = setTimeout(() => (v.style.opacity = 0), 150); }
function addKill(m) {
  const d = document.createElement('div');
  const a = document.createElement('span'); a.className = 'c' + m.kt; a.textContent = m.k;
  const mid = document.createElement('span'); mid.textContent = ` [${WEAPONS[m.w].name}${m.hs ? ' ⌖' : ''}] `;
  const v = document.createElement('span'); v.className = 'c' + m.vt; v.textContent = m.v;
  d.append(a, mid, v); $('killfeed').prepend(d); setTimeout(() => d.remove(), 6000);
  while ($('killfeed').children.length > 6) $('killfeed').lastChild.remove();
}
function updateTimer() {
  const left = Math.max(0, Math.ceil((phaseEndAt - performance.now()) / 1000));
  $('timer').textContent = phase === 'freeze' ? 'Alış ' + left : Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
  $('roundInfo').textContent = `Raund ${roundNo}` + (practice ? ' · məşq' : '');
}
function updateHud() {
  $('scCT').textContent = score.CT; $('scT').textContent = score.T;
  $('hp').textContent = me.alive ? Math.max(0, me.hp) : 0; $('ar').textContent = Math.round(me.armor);
  $('money').textContent = '$' + me.money;
  const cw = curW();
  if (cw) { const w = WEAPONS[cw.id]; $('wname').textContent = w.name; $('ammo').innerHTML = w.cat === 'knife' ? '' : `${cw.mag} <small>/ ${cw.res}</small>`; }
  else { $('wname').textContent = ''; $('ammo').textContent = ''; }
  const sl = $('slots'); sl.innerHTML = '';
  [['primary', '1'], ['secondary', '2'], ['knife', '3']].forEach(([s, k]) => { const w = me.w && me.w[s]; if (!w) return; const d = document.createElement('div'); d.className = me.slot === s ? 'cur' : ''; d.textContent = `${k}  ${WEAPONS[w.id].name}`; sl.append(d); });
}
function renderScore() {
  if (!room) return; const sc = $('score');
  const rows = (t) => room.players.filter((p) => p.team === t).map((p) => { const q = snap.get(p.id); return { name: p.name, k: q ? q.k : p.k, d: q ? q.d : p.d, alive: q ? q.alive : false, me: p.id === myId }; }).sort((a, b) => b.k - a.k);
  let h = '';
  for (const t of ['CT', 'T']) {
    h += `<table><tr><th class="c${t}">${t === 'T' ? 'Terrorçular' : 'Əks-terrorçular'} — ${score[t]}</th><th>Öldürmə</th><th>Ölüm</th></tr>`;
    for (const r of rows(t)) h += `<tr class="${r.alive ? '' : 'dead'}"><td>${r.me ? '► ' : ''}${esc(r.name)}</td><td>${r.k}</td><td>${r.d}</td></tr>`;
    h += '</table><br>';
  }
  sc.innerHTML = h;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---- alış menyusu ----
function canBuyNow() {
  const inZone = me.team === 'T' ? P.z >= 29 : P.z <= -29;
  return me.alive && inZone && (phase === 'freeze' || (phase === 'live' && performance.now() - liveStartAt < C.BUY_TIME * 1000));
}
function toggleBuy() {
  buyOpen = !buyOpen;
  if (buyOpen) { document.exitPointerLock(); renderBuy(); $('buy').style.display = 'block'; }
  else { $('buy').style.display = 'none'; $('gl').requestPointerLock(); }
  updatePause();
}
function renderBuy() {
  const ok = canBuyNow(); const b = $('buy');
  let h = `<div style="max-width:1100px;margin:0 auto"><h2>Alış menyusu — <span style="color:#7ee787">$${me.money}</span> <button id="bx" class="sec" style="float:right">Bağla (B)</button></h2>`;
  h += ok ? '' : '<div style="color:#f85149;margin-top:6px">Hazırda alış etmək olmur (yalnız raund əvvəli, öz doğulma zonanda).</div>';
  h += '<div class="grid">';
  for (const c of CATS) {
    h += `<div class="cat"><h2>${c.name}</h2>`;
    for (const id of c.ids) { const w = WEAPONS[id]; const has = me.w && me.w[w.slot] && me.w[w.slot].id === id; h += `<div class="it ${!ok || me.money < w.price ? 'no' : ''} ${has ? 'has' : ''}" data-id="${id}"><span>${w.name}</span><span>$${w.price}</span></div>`; }
    h += '</div>';
  }
  h += `<div class="cat"><h2>Ekipirovka</h2><div class="it ${!ok || me.money < C.KEVLAR || me.armor >= 100 ? 'no' : ''} ${me.armor >= 100 ? 'has' : ''}" data-id="kevlar"><span>Zireh</span><span>$${C.KEVLAR}</span></div></div>`;
  h += '</div></div>';
  b.innerHTML = h;
  b.querySelectorAll('.it').forEach((e) => (e.onclick = () => { if (!e.classList.contains('no')) send({ t: 'buy', id: e.dataset.id }); }));
  $('bx').onclick = toggleBuy;
}

// ======================= MATÇ YAŞAM DÖVRÜ =======================
function startMatchUI() {
  inMatch = true; initGame(); screen('game');
  snap.clear(); for (const r of remote.values()) scene.remove(r.root); remote.clear();
  score = { T: 0, CT: 0 }; vmId = null; keys = {}; buyOpen = false; $('buy').style.display = 'none';
  updatePause(); updateHud();
}
function quitMatch() {
  inMatch = false; locked = false; buyOpen = false; $('buy').style.display = 'none'; $('pause').style.display = 'none'; $('score').style.display = 'none';
  if (document.pointerLockElement) document.exitPointerLock();
  me.alive = false;
  dropList = []; if (scene) for (const id of [...dropped.keys()]) removeDropVisual(id);
  $('pickupHint').style.display = 'none';
}

connect();
})();
