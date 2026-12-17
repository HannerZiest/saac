#!/usr/bin/env node
/* =========================================================================
   tools/balance-sim.js -- play the game badly, on purpose, and time it.

   Loads the real game files headlessly and drives them with a simple
   competent-but-not-good player: back away from whatever is closest, shoot
   at it, pick things up. It then reports, per floor, how long a room takes
   to clear and how much health it costs.

   The point is not to win, it is to get numbers that say whether a floor is
   a walkover or a wall.

   Usage: node tools/balance-sim.js [runs-per-floor]
   ========================================================================= */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const FILES = [];
INDEX.replace(/<script src="js\/([^"]+)"><\/script>/g, function (_, f) { FILES.push(f); return _; });

function makeCtx() {
  const gradient = { addColorStop: function () {} };
  const target = {
    canvas: { width: 960, height: 640 },
    createLinearGradient: function () { return gradient; },
    createRadialGradient: function () { return gradient; },
    measureText: function () { return { width: 10 }; },
    getImageData: function () { return { data: [] }; }
  };
  return new Proxy(target, {
    get: function (o, p) { return (p in o) ? o[p] : function () {}; },
    set: function (o, p, v) { o[p] = v; return true; }
  });
}

const listeners = {};
const sandbox = {
  console: { log: function () {}, warn: function () {}, error: function () {} },
  Math: Math,
  requestAnimationFrame: function () { return 0; },
  document: {
    getElementById: function () {
      return { width: 960, height: 640, getContext: function () { return makeCtx(); } };
    },
    createElement: function () {
      return { width: 0, height: 0, getContext: function () { return makeCtx(); } };
    }
  }
};
sandbox.window = sandbox;
sandbox.window.addEventListener = function (t, fn) { (listeners[t] = listeners[t] || []).push(fn); };
sandbox.window.removeEventListener = function (t, fn) {
  const l = listeners[t]; if (!l) return;
  const i = l.indexOf(fn); if (i !== -1) l.splice(i, 1);
};

vm.createContext(sandbox);
FILES.forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), sandbox, { filename: 'js/' + f });
});
vm.runInContext(
  'window.__x = { Input, ITEMS, pickItem, THEMES, CHARACTERS, ROOM_NORMAL, ROOM_BOSS,' +
  ' TILE, ROOM_W, ROOM_H, DIRS };', sandbox, { filename: 'exports' });

const G = sandbox.GAME;
const X = sandbox.__x;
const DT = 1 / 60;

/* ---- the autopilot ------------------------------------------------------- */
const AIM = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

function clearKeys() {
  X.Input.down = {};
  X.Input.justDown = {};
  X.Input.arrowStack = [];
}

function drive() {
  const p = G.player;
  const room = G.room;
  clearKeys();

  /* the closest thing that wants to hurt you */
  let target = null, bd = Infinity;
  for (let i = 0; i < room.enemies.length; i++) {
    const e = room.enemies[i];
    if (!e.countsForClear && !e.isPolice) continue;
    if (e.spawnT > 0) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < bd) { bd = d; target = e; }
  }
  if (!target) return;

  const dx = target.x - p.x, dy = target.y - p.y;

  /* shoot along whichever axis lines up best */
  X.Input.down[Math.abs(dx) > Math.abs(dy)
    ? (dx > 0 ? AIM.right : AIM.left)
    : (dy > 0 ? AIM.down : AIM.up)] = true;
  X.Input.arrowStack = [Math.abs(dx) > Math.abs(dy)
    ? (dx > 0 ? AIM.right : AIM.left)
    : (dy > 0 ? AIM.down : AIM.up)];

  /* hold a middling range: back off when crowded, close in when too far */
  const want = bd < 150 ? -1 : (bd > 260 ? 1 : 0);
  if (want !== 0) {
    const n = Math.max(1e-4, Math.hypot(dx, dy));
    const mx = (dx / n) * want, my = (dy / n) * want;
    if (mx > 0.3) X.Input.down.KeyD = true; else if (mx < -0.3) X.Input.down.KeyA = true;
    if (my > 0.3) X.Input.down.KeyS = true; else if (my < -0.3) X.Input.down.KeyW = true;
  } else {
    /* strafe, so it is not a stationary target */
    const t = Math.floor(G.time * 1.5) % 4;
    X.Input.down[['KeyA', 'KeyW', 'KeyD', 'KeyS'][t]] = true;
  }
}

function frame() {
  drive();
  G.update(DT);
  X.Input.endFrame();
}

/* ---- the experiment ------------------------------------------------------- */
function equipForFloor(n) {
  /* roughly what a run would be carrying by then: a treasure item, a boss
     item and a shop item per floor cleared */
  const owned = [];
  for (let i = 0; i < (n - 1) * 2; i++) {
    const pool = i % 2 === 0 ? 'treasure' : 'boss';
    const item = sandbox.pickItem(owned, pool);
    owned.push(item);
    G.player.addItem(item, G);
  }
}

function runFloor(floorNum, character) {
  G.startRun(character);
  G.floorNum = floorNum;
  G.buildFloor();
  G.transitionT = 0;
  equipForFloor(floorNum);

  const stats = { rooms: 0, frames: 0, damage: 0, died: false, timeouts: 0 };
  const rooms = G.floor.list.filter(function (r) { return r.type === X.ROOM_NORMAL; });

  for (let i = 0; i < rooms.length && i < 6; i++) {
    const room = rooms[i];
    G.room = room;
    room.visited = true;
    room.spawnContents(G);
    if (room.cleared) continue;

    G.player.x = X.ROOM_W / 2;
    G.player.y = X.ROOM_H / 2;
    G.player.invuln = 0.5;
    const hpBefore = G.player.health + G.player.soulHearts;

    let f = 0;
    while (!room.cleared && f < 60 * 70 && !G.player.dead) { frame(); f++; }

    stats.frames += f;
    stats.rooms++;
    stats.damage += Math.max(0, hpBefore - (G.player.health + G.player.soulHearts));
    if (f >= 60 * 70) stats.timeouts++;
    if (G.player.dead) { stats.died = true; break; }

    /* heal a little between rooms, as pickups would */
    G.player.heal(1);
  }
  return stats;
}

function runBoss(floorNum) {
  G.startRun();
  G.floorNum = floorNum;
  G.buildFloor();
  G.transitionT = 0;
  equipForFloor(floorNum);

  const room = G.floor.boss;
  G.room = room;
  room.visited = true;
  room.spawnContents(G);
  G.player.x = X.ROOM_W / 2;
  G.player.y = X.ROOM_H * 0.75;
  G.player.invuln = 0.5;

  const hpBefore = G.player.health + G.player.soulHearts;
  let f = 0;
  while (!room.cleared && f < 60 * 180 && !G.player.dead) { frame(); f++; }
  return {
    seconds: f / 60,
    damage: Math.max(0, hpBefore - (G.player.health + G.player.soulHearts)),
    died: G.player.dead,
    timeout: f >= 60 * 180
  };
}

/* ---- report ---------------------------------------------------------------- */
const RUNS = parseInt(process.argv[2], 10) || 3;

console.log('\nROOMS  (' + RUNS + ' runs per floor, up to 6 rooms each)');
console.log('floor   theme             sec/room   half-hearts/room   deaths   stalls');
for (let n = 1; n <= 6; n++) {
  let rooms = 0, frames = 0, dmg = 0, deaths = 0, stalls = 0;
  for (let r = 0; r < RUNS; r++) {
    const s = runFloor(n);
    rooms += s.rooms; frames += s.frames; dmg += s.damage;
    if (s.died) deaths++;
    stalls += s.timeouts;
  }
  const theme = X.THEMES[(n - 1) % X.THEMES.length].name;
  console.log('  ' + n + '     ' + theme.padEnd(18) +
    (rooms ? (frames / 60 / rooms).toFixed(1) : '--').padStart(6) +
    (rooms ? (dmg / rooms).toFixed(2) : '--').padStart(17) +
    String(deaths).padStart(9) + String(stalls).padStart(9));
}

console.log('\nBOSSES  (' + RUNS + ' runs per floor)');
console.log('floor   seconds   half-hearts   deaths   stalls');
for (let n = 1; n <= 6; n++) {
  let sec = 0, dmg = 0, deaths = 0, stalls = 0;
  for (let r = 0; r < RUNS; r++) {
    const s = runBoss(n);
    sec += s.seconds; dmg += s.damage;
    if (s.died) deaths++;
    if (s.timeout) stalls++;
  }
  console.log('  ' + n + '    ' + (sec / RUNS).toFixed(1).padStart(7) +
    (dmg / RUNS).toFixed(1).padStart(14) +
    String(deaths).padStart(9) + String(stalls).padStart(9));
}

console.log('\nCHARACTERS  (floor 3, ' + RUNS + ' runs each)');
console.log('who      sec/room   half-hearts/room   deaths');
X.CHARACTERS.forEach(function (c) {
  let rooms = 0, frames = 0, dmg = 0, deaths = 0;
  for (let r = 0; r < RUNS; r++) {
    const s = runFloor(3, c);
    rooms += s.rooms; frames += s.frames; dmg += s.damage;
    if (s.died) deaths++;
  }
  console.log('  ' + c.name.padEnd(7) +
    (rooms ? (frames / 60 / rooms).toFixed(1) : '--').padStart(7) +
    (rooms ? (dmg / rooms).toFixed(2) : '--').padStart(17) +
    String(deaths).padStart(9));
});
console.log('');
