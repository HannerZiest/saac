/* =========================================================================
   tests/smoke-test.js -- headless logic test for the game.

   Runs the real game files in a Node VM with a stubbed DOM + 2D canvas
   context, then drives the game frame by frame:

     * floor layouts are valid trees with a boss room and matching doors
     * rooms clear, doors open, and transitions land the player inside
     * the player never ends up inside a wall or a rock
     * the boss fight resolves into the win state, descending works
     * dying resolves into the game-over state and restarting works
     * a random-input soak run raises no exceptions

   Usage:  node tests/smoke-test.js
   ========================================================================= */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const FILES = [
  'utils.js', 'input.js', 'projectile.js', 'particles.js', 'items.js',
  'pickups.js', 'player.js', 'enemies.js', 'boss.js', 'room.js',
  'floor.js', 'ui.js', 'game.js'
];

/* ---- stubs -------------------------------------------------------------- */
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
    get: function (obj, prop) {
      if (prop in obj) return obj[prop];
      return function () {};        // any other ctx method: no-op
    },
    set: function (obj, prop, value) { obj[prop] = value; return true; }
  });
}

const listeners = {};
const sandbox = {
  console: console,
  Math: Math,
  requestAnimationFrame: function () { return 0; },
  document: {
    getElementById: function () {
      return { width: 960, height: 640, getContext: function () { return makeCtx(); } };
    }
  }
};
sandbox.window = sandbox;
sandbox.window.addEventListener = function (type, fn) {
  (listeners[type] = listeners[type] || []).push(fn);
};

vm.createContext(sandbox);
FILES.forEach(function (f) {
  const src = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
  vm.runInContext(src, sandbox, { filename: 'js/' + f });
});

/* Top-level `const`/`class` live in the global *lexical* scope (exactly as
   they do across <script> tags in a browser), so they are not properties of
   `window`. Re-export the ones the test needs. */
vm.runInContext(
  'window.__exports = { TILE, ROOM_W, ROOM_H, ROOM_COLS, ROOM_ROWS, DOOR_COL, DOOR_ROW,' +
  ' DIRS, OPPOSITE, ROOM_START, ROOM_NORMAL, ROOM_TREASURE, ROOM_BOSS,' +
  ' generateFloor, makeEnemy, Input, Pickup, ITEMS };',
  sandbox, { filename: 'test-exports' });

const G = sandbox.GAME;
const S = sandbox.__exports;   // shorthand for the game's globals

/* ---- test helpers -------------------------------------------------------- */
let failures = 0;
let checks = 0;
function ok(cond, label) {
  checks++;
  if (!cond) { failures++; console.error('  FAIL: ' + label); }
}
function section(name) { console.log('\n== ' + name); }

function key(type, code) {
  (listeners[type] || []).forEach(function (fn) {
    fn({ code: code, repeat: false, preventDefault: function () {} });
  });
}
function press(code) { key('keydown', code); }
function release(code) { key('keyup', code); }
function tap(code) { press(code); frame(); release(code); }

const DT = 1 / 60;
function frame(n) {
  const count = n || 1;
  for (let i = 0; i < count; i++) {
    G.update(DT);
    G.draw();              // exercise the render path too
    S.Input.endFrame();
  }
}

/* Skip whatever freeze timers are running (room fade, boss intro...). */
function settle() {
  let guard = 0;
  while ((G.transitionT > 0 || G.bossDeathT > 0) && guard++ < 400) frame();
}

function playerOverlapsSolid() {
  const p = G.player;
  const solids = G.room.getSolids();
  for (let i = 0; i < solids.length; i++) {
    const r = solids[i];
    const nx = Math.max(r.x, Math.min(p.x, r.x + r.w));
    const ny = Math.max(r.y, Math.min(p.y, r.y + r.h));
    const d = Math.hypot(p.x - nx, p.y - ny);
    if (d < p.r - 1.0) return { rect: r, depth: p.r - d };
  }
  return null;
}

function killEnemies() {
  const list = G.room.enemies;
  for (let i = 0; i < list.length; i++) list[i].hurt(99999, 0, 0);
  frame(2);
}

/* Walk the player into the door on side `dir` and confirm the room changes. */
function goThroughDoor(dir) {
  const before = G.room;
  const target = { 0: 'KeyW', 1: 'KeyD', 2: 'KeyS', 3: 'KeyA' }[dir];
  /* line up with the doorway first */
  if (dir === 0 || dir === 2) G.player.x = S.ROOM_W / 2;
  else G.player.y = S.ROOM_H / 2;
  press(target);
  let guard = 0;
  while (G.room === before && guard++ < 300) frame();
  release(target);
  settle();
  return G.room !== before;
}

/* ---- 1. floor generation ------------------------------------------------- */
section('floor generation (200 floors)');
for (let f = 1; f <= 200; f++) {
  const floorNum = 1 + (f % 5);
  const floor = S.generateFloor(floorNum);

  ok(floor.list.length >= 6, 'floor has at least 6 rooms');
  ok(floor.start && floor.start.type === S.ROOM_START, 'start room exists');

  const bosses = floor.list.filter(function (r) { return r.type === S.ROOM_BOSS; });
  ok(bosses.length === 1, 'exactly one boss room');

  /* doors must be symmetric and point at a real room */
  let symmetric = true, dangling = false;
  floor.list.forEach(function (r) {
    for (let d = 0; d < 4; d++) {
      const n = floor.at(r.gx + S.DIRS[d].dx, r.gy + S.DIRS[d].dy);
      if (r.doors[d] && !n) dangling = true;
      if (r.doors[d] && n && !n.doors[S.OPPOSITE[d]]) symmetric = false;
      if (!r.doors[d] && n) symmetric = false;
    }
  });
  ok(symmetric, 'doors are symmetric between neighbours');
  ok(!dangling, 'no door leads outside the map');

  /* every room reachable from the start */
  const seen = {};
  const queue = [floor.start];
  seen[floor.start.key] = true;
  while (queue.length) {
    const r = queue.shift();
    for (let d = 0; d < 4; d++) {
      if (!r.doors[d]) continue;
      const n = floor.at(r.gx + S.DIRS[d].dx, r.gy + S.DIRS[d].dy);
      if (n && !seen[n.key]) { seen[n.key] = true; queue.push(n); }
    }
  }
  ok(Object.keys(seen).length === floor.list.length, 'every room is reachable');

  /* rocks never block the lanes that lead to the doors */
  let laneBlocked = false, enemyOnRock = false;
  floor.list.forEach(function (r) {
    r.rocks.forEach(function (k) {
      if (k.col === S.DOOR_COL || k.row === S.DOOR_ROW) laneBlocked = true;
      if (k.col < 1 || k.col > S.ROOM_COLS - 2 || k.row < 1 || k.row > S.ROOM_ROWS - 2) laneBlocked = true;
    });
    r.enemyDefs.forEach(function (e) {
      if (r.rocks.some(function (k) { return k.col === e.col && k.row === e.row; })) enemyOnRock = true;
    });
  });
  ok(!laneBlocked, 'no rock blocks a door lane');
  ok(!enemyOnRock, 'no enemy spawns inside a rock');
}
console.log('  layouts checked: 200');

/* ---- 2. title -> playing ------------------------------------------------- */
section('title screen and run start');
ok(G.state === 'title', 'starts on the title screen');
frame(3);
tap('Enter');
frame();
ok(G.state === 'playing', 'ENTER starts a run');
ok(G.room === G.floor.start, 'run begins in the start room');
ok(G.room.cleared, 'start room is already clear');
ok(G.player.health === 6, 'player starts with 3 hearts');
settle();

/* ---- 3. movement, collision, shooting ------------------------------------ */
section('movement, walls and shooting');
press('KeyD');
frame(120);
release('KeyD');
ok(!playerOverlapsSolid(), 'walking into the east wall does not clip through it');
ok(G.player.x < S.ROOM_W, 'player stays inside the room');

/* shoot east and make sure a tear is created and travels */
G.player.x = S.ROOM_W / 2; G.player.y = S.ROOM_H / 2;
press('ArrowRight');
frame(2);
const tears = G.room.projectiles.filter(function (p) { return p.friendly; });
ok(tears.length >= 1, 'arrow key fires a tear');
if (tears.length) {
  const t = tears[0];
  const x0 = t.x;
  frame(3);
  ok(t.x > x0, 'tear travels in the fired direction');
}
release('ArrowRight');
frame(60);
ok(G.room.projectiles.length === 0, 'tears expire / die on the wall');

/* ---- 4. clearing rooms and moving between them --------------------------- */
section('room clearing and transitions');
const floor = G.floor;

/* find a door out of the start room and use it */
let outDir = -1;
for (let d = 0; d < 4; d++) if (G.room.doors[d]) { outDir = d; break; }
ok(outDir >= 0, 'start room has at least one door');
ok(goThroughDoor(outDir), 'player can walk through an open door');
ok(!playerOverlapsSolid(), 'player lands in a legal spot after a transition');
ok(G.room.visited, 'entered room is marked visited');

const entered = G.room;
if (entered.enemies.length) {
  ok(!entered.cleared, 'a room with enemies starts uncleared');
  const solidsClosed = entered.getSolids().length;
  killEnemies();
  ok(entered.cleared, 'room clears when the last enemy dies');
  ok(entered.getSolids().length > solidsClosed, 'doors open up after clearing');
}

/* walk the whole floor to the boss room, clearing as we go */
section('walking the whole floor to the boss');
function pathTo(target) {
  const prev = {};
  const q = [G.room];
  const seen = {}; seen[G.room.key] = true;
  while (q.length) {
    const r = q.shift();
    if (r === target) break;
    for (let d = 0; d < 4; d++) {
      if (!r.doors[d]) continue;
      const n = floor.at(r.gx + S.DIRS[d].dx, r.gy + S.DIRS[d].dy);
      if (n && !seen[n.key]) { seen[n.key] = true; prev[n.key] = { room: r, dir: d }; q.push(n); }
    }
  }
  const steps = [];
  let cur = target;
  while (cur !== G.room) {
    const p = prev[cur.key];
    if (!p) return null;
    steps.unshift(p.dir);
    cur = p.room;
  }
  return steps;
}

const steps = pathTo(floor.boss);
ok(steps !== null, 'a path from the current room to the boss room exists');
let walked = 0;
if (steps) {
  for (let i = 0; i < steps.length; i++) {
    G.player.invuln = 999;               // survive the trip
    if (!G.room.cleared) killEnemies();
    ok(G.room.cleared, 'room cleared before leaving');
    const moved = goThroughDoor(steps[i]);
    ok(moved, 'transition ' + (i + 1) + '/' + steps.length + ' succeeded');
    ok(!playerOverlapsSolid(), 'no wall clipping after transition ' + (i + 1));
    if (!moved) break;
    walked++;
  }
}
ok(G.room === floor.boss, 'arrived in the boss room');
console.log('  rooms walked: ' + walked);

/* ---- 5. boss fight and the win state ------------------------------------- */
section('boss fight');
const boss = G.room.enemies.find(function (e) { return e.isBoss; });
ok(!!boss, 'boss spawned in the boss room');
ok(boss && boss.maxHp > 50, 'boss has a big health pool');
ok(!G.room.cleared, 'boss room is not clear while the boss lives');

/* let the boss actually run its attack patterns for a few seconds */
G.player.invuln = 9999;
frame(60 * 8);
ok(G.state === 'playing', 'boss fight runs without ending the game');
console.log('  boss hp after 8s of dodging: ' + Math.round(boss.hp) + '/' + boss.maxHp);

boss.hurt(99999, 0, 0);
frame(2);
ok(G.bossDeathT > 0, 'boss death starts the celebration');
settle();
ok(G.state === 'win', 'killing the boss wins the floor');
ok(G.bossReward !== null, 'a reward item is granted');
const itemCount = G.player.items.length;

tap('Enter');
frame();
ok(G.state === 'playing', 'ENTER descends to the next floor');
ok(G.floorNum === 2, 'floor counter advanced');
ok(G.player.items.length === itemCount, 'items carry over between floors');
ok(G.room === G.floor.start, 'new floor starts in its start room');
settle();

/* ---- 6. items and hearts ------------------------------------------------- */
section('pickups and items');
const dmgBefore = G.player.damage;
const testItem = S.ITEMS.find(function (i) { return i.id === 'rusty-nail'; });
G.player.addItem(testItem);
ok(G.player.damage > dmgBefore, 'a passive item changes a stat');

G.player.health = 2;
const heart = new S.Pickup(G.player.x, G.player.y, 'full');
heart.spawnT = 1;
G.room.pickups.push(heart);
frame(3);
ok(G.player.health === 4, 'walking over a heart heals two half-hearts');
ok(G.room.pickups.indexOf(heart) === -1, 'the heart is consumed');

G.player.health = G.player.maxHealth;
const heart2 = new S.Pickup(G.player.x, G.player.y, 'full');
heart2.spawnT = 1;
G.room.pickups.push(heart2);
frame(3);
ok(G.room.pickups.indexOf(heart2) !== -1, 'a heart is left alone at full health');
G.room.pickups.length = 0;

/* ---- 7. taking damage and dying ------------------------------------------ */
section('damage and game over');
G.player.invuln = 0;
G.player.health = 6;
const dummy = S.makeEnemy('gaper', G.player.x + 4, G.player.y, 1);
dummy.spawnT = 0;
G.room.enemies.push(dummy);
frame(2);
ok(G.player.health < 6, 'contact with an enemy hurts');
const hurtAt = G.player.health;
frame(10);
ok(G.player.health === hurtAt, 'invulnerability frames prevent instant chip damage');

G.player.health = 1;
G.player.invuln = 0;
let guard = 0;
while (G.state === 'playing' && guard++ < 600) frame();
ok(G.state === 'gameover', 'running out of health ends the game');

tap('KeyR');
frame();
ok(G.state === 'playing', 'R restarts the run');
ok(G.floorNum === 1, 'restart goes back to floor 1');
ok(G.player.health === 6 && G.player.items.length === 0, 'restart resets the player');
settle();

/* ---- 8. pause ------------------------------------------------------------ */
section('pause');
tap('KeyP');
frame();
ok(G.state === 'paused', 'P pauses');
const px = G.player.x;
press('KeyD');
frame(30);
release('KeyD');
ok(G.player.x === px, 'the world is frozen while paused');
tap('KeyP');
frame();
ok(G.state === 'playing', 'P resumes');

/* ---- 9. random-input soak ------------------------------------------------ */
section('random input soak (3 runs x ~40s each)');
const CODES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
let clipped = 0, escaped = 0, transitions = 0;
try {
  for (let run = 0; run < 3; run++) {
    S.Input.clear();
    G.startRun();
    settle();
    let room = G.room;
    for (let i = 0; i < 60 * 40; i++) {
      if (i % 7 === 0) {
        const c = CODES[Math.floor(Math.random() * CODES.length)];
        if (Math.random() < 0.5) press(c); else release(c);
      }
      G.player.invuln = Math.max(G.player.invuln, 0.2);   // immortal wanderer
      /* clear rooms periodically so the walker actually roams the floor */
      if (i % 180 === 179 && G.state === 'playing' && !G.room.cleared) killEnemies();
      /* and now and then aim it at a door so transitions get exercised */
      if (i % 240 === 239 && G.state === 'playing' && G.room.cleared) {
        const open = [];
        for (let d = 0; d < 4; d++) if (G.room.doors[d]) open.push(d);
        if (open.length) {
          const d = open[Math.floor(Math.random() * open.length)];
          CODES.forEach(release);
          if (d === 0 || d === 2) G.player.x = S.ROOM_W / 2;
          else G.player.y = S.ROOM_H / 2;
          press({ 0: 'KeyW', 1: 'KeyD', 2: 'KeyS', 3: 'KeyA' }[d]);
        }
      }
      frame();
      if (G.state === 'win') { tap('Enter'); settle(); }
      if (G.state === 'gameover') { tap('KeyR'); settle(); }
      if (G.room !== room) { room = G.room; transitions++; }
      if (G.state === 'playing' && G.transitionT <= 0) {
        if (playerOverlapsSolid()) clipped++;
        const p = G.player;
        if (p.x < -40 || p.x > S.ROOM_W + 40 || p.y < -40 || p.y > S.ROOM_H + 40) escaped++;
      }
    }
    CODES.forEach(release);
  }
  ok(true, 'soak run completed without throwing');
} catch (err) {
  ok(false, 'soak run threw: ' + (err && err.stack));
}
ok(clipped === 0, 'player never ended a frame inside a solid (' + clipped + ' violations)');
ok(escaped === 0, 'player never left the room bounds (' + escaped + ' violations)');
console.log('  room transitions during soak: ' + transitions);

/* ---- summary ------------------------------------------------------------- */
console.log('\n' + (failures === 0 ? 'ALL GOOD' : 'FAILURES') +
  ': ' + (checks - failures) + '/' + checks + ' checks passed');
process.exit(failures === 0 ? 0 : 1);
