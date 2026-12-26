// Həm server, həm də brauzer tərəfindən istifadə olunan ümumi məlumatlar:
// silahlar, xəritə, sabitlər, şüa-qutu kəsişməsi
(function (root) {
  'use strict';

  const C = {
    HP: 100, EYE: 1.62, R: 0.35, H: 1.8,
    SPEED: 5.6, JUMP: 7.6, GRAVITY: 22,
    FREEZE: 10,        // raund əvvəli alış vaxtı (hərəkət yoxdur), saniyə
    ROUND_TIME: 115,   // raund müddəti
    END_TIME: 5,       // raund sonu fasilə
    BUY_TIME: 15,      // raund başladıqdan sonra alış üçün əlavə vaxt
    START_MONEY: 800, MAX_MONEY: 16000,
    WIN_MONEY: 3250, LOSS_BASE: 1400, LOSS_STEP: 500, LOSS_MAX: 3400,
    KEVLAR: 650,
  };

  // ---------------- 13 SİLAH ----------------
  const W = {};
  function def(o) {
    W[o.id] = Object.assign({
      pellets: 1, uspread: null, scope: 0, range: 300, heat: 0.003, kick: 0.02,
      move: 0.04, speed: 1, auto: false, hs: 2, res: 0, mag: 0, reload: 0,
    }, o);
  }
  // Bıçaq
  def({ id: 'knife', name: 'Bıçaq', cat: 'knife', slot: 'knife', price: 0, dmg: 40, hs: 1, rate: 1.6, range: 2.6, kill: 1500, speed: 1.0, kick: 0, move: 0, heat: 0 });
  // Tapançalar
  def({ id: 'glock', name: 'Glock-18', cat: 'pistol', slot: 'secondary', price: 200, dmg: 30, hs: 2.5, rate: 6.5, mag: 20, res: 100, reload: 2.2, spread: 0.009, move: 0.03, kick: 0.022, heat: 0.004, kill: 300 });
  def({ id: 'usp', name: 'USP-S', cat: 'pistol', slot: 'secondary', price: 200, dmg: 35, hs: 2.5, rate: 5.5, mag: 12, res: 48, reload: 2.2, spread: 0.006, move: 0.03, kick: 0.025, heat: 0.004, kill: 300 });
  def({ id: 'deagle', name: 'Desert Eagle', cat: 'pistol', slot: 'secondary', price: 700, dmg: 62, hs: 3.0, rate: 2.2, mag: 7, res: 35, reload: 2.2, spread: 0.006, move: 0.06, kick: 0.07, heat: 0.015, speed: 0.97, kill: 300 });
  // Avtomatlar (SMG)
  def({ id: 'mp9', name: 'MP9', cat: 'smg', slot: 'primary', price: 1250, dmg: 26, hs: 2.0, rate: 14, auto: true, mag: 30, res: 120, reload: 2.1, spread: 0.012, move: 0.03, kick: 0.014, heat: 0.0025, speed: 1.0, kill: 600 });
  def({ id: 'mp5', name: 'MP5-SD', cat: 'smg', slot: 'primary', price: 1500, dmg: 27, hs: 2.2, rate: 12.5, auto: true, mag: 30, res: 120, reload: 2.3, spread: 0.011, move: 0.03, kick: 0.014, heat: 0.0025, speed: 0.98, kill: 600 });
  def({ id: 'p90', name: 'P90', cat: 'smg', slot: 'primary', price: 2350, dmg: 26, hs: 2.0, rate: 15, auto: true, mag: 50, res: 100, reload: 3.2, spread: 0.014, move: 0.035, kick: 0.014, heat: 0.0025, speed: 0.95, kill: 300 });
  // Tüfənglər
  def({ id: 'galil', name: 'Galil AR', cat: 'rifle', slot: 'primary', price: 1800, dmg: 30, hs: 3.5, rate: 11, auto: true, mag: 35, res: 90, reload: 2.8, spread: 0.009, move: 0.045, kick: 0.02, heat: 0.003, speed: 0.93, kill: 300 });
  def({ id: 'ak47', name: 'AK-47', cat: 'rifle', slot: 'primary', price: 2700, dmg: 36, hs: 4.0, rate: 10, auto: true, mag: 30, res: 90, reload: 2.5, spread: 0.008, move: 0.05, kick: 0.028, heat: 0.0035, speed: 0.9, kill: 300 });
  def({ id: 'm4a4', name: 'M4A4', cat: 'rifle', slot: 'primary', price: 3100, dmg: 33, hs: 3.8, rate: 11, auto: true, mag: 30, res: 90, reload: 3.1, spread: 0.007, move: 0.045, kick: 0.02, heat: 0.003, speed: 0.92, kill: 300 });
  // Snayperlər
  def({ id: 'ssg08', name: 'SSG 08', cat: 'sniper', slot: 'primary', price: 1700, dmg: 88, hs: 3.0, rate: 1.1, mag: 10, res: 90, reload: 3.7, spread: 0.0006, uspread: 0.05, move: 0.06, kick: 0.05, heat: 0, scope: 1, speed: 0.96, kill: 300 });
  def({ id: 'awp', name: 'AWP', cat: 'sniper', slot: 'primary', price: 4750, dmg: 115, hs: 2.0, rate: 0.75, mag: 5, res: 30, reload: 3.6, spread: 0.0004, uspread: 0.08, move: 0.08, kick: 0.09, heat: 0, scope: 2, speed: 0.84, kill: 100 });
  // Pompalı
  def({ id: 'nova', name: 'Nova', cat: 'shotgun', slot: 'primary', price: 1050, dmg: 20, hs: 1.5, rate: 1.2, mag: 8, res: 32, reload: 3.5, pellets: 9, spread: 0.05, move: 0.03, kick: 0.06, heat: 0, speed: 0.93, kill: 900 });

  const CATS = [
    { name: 'Tapançalar', ids: ['glock', 'usp', 'deagle'] },
    { name: 'Avtomatlar (SMG)', ids: ['mp9', 'mp5', 'p90'] },
    { name: 'Tüfənglər', ids: ['galil', 'ak47', 'm4a4'] },
    { name: 'Snayperlər', ids: ['ssg08', 'awp'] },
    { name: 'Pompalı', ids: ['nova'] },
  ];

  // ---------------- XƏRİTƏ ----------------
  const BOXES = [];
  function add(k, x1, y1, z1, x2, y2, z2) { BOXES.push({ k, min: [x1, y1, z1], max: [x2, y2, z2] }); }
  // x>=0, z<=0 künc üçün verilir, 4 simmetrik nüsxə yaradılır
  function mirror4(k, x1, y1, z1, x2, y2, z2) {
    add(k, x1, y1, z1, x2, y2, z2);
    add(k, -x2, y1, z1, -x1, y2, z2);
    add(k, x1, y1, -z2, x2, y2, -z1);
    add(k, -x2, y1, -z2, -x1, y2, -z1);
  }
  // xarici divarlar
  add('wall', -41, 0, -41, 41, 7, -40);
  add('wall', -41, 0, 40, 41, 7, 41);
  add('wall', -41, 0, -40, -40, 7, 40);
  add('wall', 40, 0, -40, 41, 7, 40);
  // mərkəz blok
  add('wall', -5, 0, -5, 5, 4.5, 5);
  // zolaq ayırıcıları, uzun yan divarlar, spawn örtüyü
  mirror4('wall', 9, 0, -12, 22, 4, -10);
  mirror4('wall', 28, 0, -28, 30, 4, -14);
  mirror4('wall', 8, 0, -30, 12, 3, -29);
  // yeşiklər və platformalar
  mirror4('crate', 14, 0, -22, 16, 2, -20);
  mirror4('crate', 17, 0, -6, 19, 2, -4);
  mirror4('crate', 2, 0, -22, 5, 3, -19);
  mirror4('crate', 24, 0, -37, 26, 2, -35);
  mirror4('plat', 33, 0, -22, 37, 1, -16);
  mirror4('crate', 33, 0, -8, 35, 2, -6);
  mirror4('crate', 6, 0, -17, 8, 2, -15);
  mirror4('crate', 20, 0, -26, 22, 2, -24);
  mirror4('plat', 12, 0, -5, 15, 1, -2);

  // komanda doğulma nöqtələri (hər komanda üçün 10 yer)
  function spawnPoint(team, i) {
    const row = i % 2, col = Math.floor(i / 2) % 5;
    const x = (col - 2) * 4;
    const z = 33 + 3 * row;
    return team === 'T' ? { x, z, yaw: 0 } : { x, z: -z, yaw: Math.PI };
  }

  // şüa – qutu kəsişməsi. Qaytarır: t (>=0) və ya -1
  function rayAABB(o, d, mn, mx, maxT) {
    let tmin = 0, tmax = maxT;
    for (let i = 0; i < 3; i++) {
      const di = d[i];
      if (Math.abs(di) < 1e-9) {
        if (o[i] < mn[i] || o[i] > mx[i]) return -1;
      } else {
        let t1 = (mn[i] - o[i]) / di, t2 = (mx[i] - o[i]) / di;
        if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return -1;
      }
    }
    return tmin;
  }

  const api = { C, WEAPONS: W, CATS, BOXES, spawnPoint, rayAABB };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CS = api;
})(typeof window !== 'undefined' ? window : globalThis);
