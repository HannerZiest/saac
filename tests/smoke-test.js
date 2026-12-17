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
  'utils.js', 'audio.js', 'characters.js', 'themes.js', 'render.js', 'input.js', 'particles.js',
  'projectile.js', 'items.js', 'pickups.js', 'player.js', 'enemies.js',
  'hazards.js', 'law.js', 'bosses.js', 'npcs.js', 'room.js', 'floor.js',
  'ui.js', 'game.js'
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
    },
    createElement: function () {
      return { width: 0, height: 0, getContext: function () { return makeCtx(); } };
    }
  }
};
sandbox.window = sandbox;
sandbox.window.addEventListener = function (type, fn) {
  (listeners[type] = listeners[type] || []).push(fn);
};
sandbox.window.removeEventListener = function (type, fn) {
  const list = listeners[type];
  if (!list) return;
  const i = list.indexOf(fn);
  if (i !== -1) list.splice(i, 1);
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
  ' DIRS, OPPOSITE, FLOOR_GRID, HUD_H, CANVAS_W, CANVAS_H,' +
  ' ROOM_START, ROOM_NORMAL, ROOM_TREASURE, ROOM_BOSS, ROOM_SHOP, ROOM_SECRET,' +
  ' ROOM_DEVIL, ROOM_ANGEL, THEMES, themeForFloor,' +
  ' generateFloor, makeEnemy, makeBoss, enemyPoolForFloor, Input, Pickup, Projectile,' +
  ' Trapdoor, Portal, Room, Spikes, Pit, FirePit, ITEMS, ITEMS_BY_ID, pickItem, Police, Innocent, Wanted,' +
  ' WANTED_MAX, WANTED_CHANCE_PER_STAR, Particles, Renderer, Swat, SOUL_MAX, CHARACTERS, characterAt, Music, Player };',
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
  /* dispatch over a copy, the way a browser does: a listener that removes
     itself mid-dispatch must not make the next one get skipped */
  (listeners[type] || []).slice().forEach(function (fn) {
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
  /* bystanders never block a clear, and splitters leave children behind */
  for (let pass = 0; pass < 5; pass++) {
    const list = G.room.enemies.slice();
    for (let i = 0; i < list.length; i++) {
      if (list[i].isInnocent || list[i].dead) continue;
      list[i].hurt(99999, 0, 0, G);
    }
    frame(2);
    const left = G.room.enemies.filter(function (e) { return e.countsForClear; }).length;
    if (left === 0) break;
  }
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
  if (G.room === before) {
    console.error('    [dbg] stuck dir=' + dir + ' pos=' + G.player.x.toFixed(1) + ',' +
      G.player.y.toFixed(1) + ' cleared=' + before.cleared + ' doors=' + JSON.stringify(before.doors) +
      ' secret=' + JSON.stringify(before.doorSecret) + ' enemies=' + before.enemies.length +
      ' counts=' + before.enemies.filter(function(e){return e.countsForClear;}).length);
  }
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
      if (!r.doors[d] || r.doorSecret[d]) continue;   // reachability ignores sealed walls
      const n = floor.at(r.gx + S.DIRS[d].dx, r.gy + S.DIRS[d].dy);
      if (n && !seen[n.key]) { seen[n.key] = true; queue.push(n); }
    }
  }
  const normallyReachable = floor.list.filter(function (r) { return r.type !== S.ROOM_SECRET; }).length;
  ok(Object.keys(seen).length === normallyReachable, 'every room bar the secret one is reachable on foot');
  ok(floor.list.some(function (r) { return r.type === S.ROOM_SECRET; }), 'the floor hides a secret room');
  const secret = floor.list.find(function (r) { return r.type === S.ROOM_SECRET; });
  if (secret) {
    let sealed = 0, neighbours = 0;
    for (let d = 0; d < 4; d++) {
      if (!secret.doors[d]) continue;
      neighbours++;
      if (secret.doorSecret[d]) sealed++;
      const n = floor.at(secret.gx + S.DIRS[d].dx, secret.gy + S.DIRS[d].dy);
      if (n) ok(n.doorSecret[S.OPPOSITE[d]], 'the wall into the secret room is sealed from both sides');
    }
    ok(neighbours >= 1, 'the secret room touches the rest of the floor');
    ok(sealed === neighbours, 'every way into the secret room needs a bomb');
  }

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
for (let d = 0; d < 4; d++) if (G.room.doors[d] && !G.room.doorSecret[d]) { outDir = d; break; }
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
      if (!r.doors[d] || r.doorSecret[d]) continue;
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

/* ---- 5. boss fight, the reward on the floor, and the hatch --------------- */
section('boss fight');
const bosses = G.room.enemies.filter(function (e) { return e.isBoss; });
ok(bosses.length >= 1, 'boss spawned in the boss room');
const bossHp = bosses.reduce(function (a, b) { return a + b.maxHp; }, 0);
ok(bossHp > 50, 'boss has a big health pool');
ok(!G.room.cleared, 'boss room is not clear while the boss lives');
if (bosses.length) console.log('  boss: ' + bosses[0].title + ' (' + bossHp + ' hp, ' + bosses.length + ' bod' + (bosses.length > 1 ? 'ies' : 'y') + ')');

/* let it actually run its attack patterns for a few seconds */
G.player.invuln = 9999;
frame(60 * 8);
ok(G.state === 'playing', 'boss fight runs without ending the game');

bosses.forEach(function (b) { b.hurt(99999, 0, 0, G); });
frame(4);
ok(G.state === 'playing', 'the kill does not interrupt the run with a menu');
ok(!!G.room.trapdoor, 'a hatch opens once the boss is down');
const reward = G.room.pickups.find(function (pk) { return pk.kind === 'item'; });
ok(!!reward, 'the reward item drops in the room itself');
if (reward) {
  ok(Math.abs(reward.x - S.ROOM_W / 2) < 40, 'the reward lands in the middle of the room');
}

const itemsBefore = G.player.items.length;
if (reward) {
  G.player.x = reward.x; G.player.y = reward.y;
  reward.spawnT = 1;
  frame(3);
  ok(G.player.items.length === itemsBefore + 1, 'the boss reward can be walked over and picked up');
}

/* the hatch is opt-in: standing anywhere else leaves you on the floor */
G.player.x = S.ROOM_W * 0.5; G.player.y = S.ROOM_H * 0.3;
frame(10);
ok(G.floorNum === 1, 'you are not forced down until you step on the hatch');

G.player.x = G.room.trapdoor.x; G.player.y = G.room.trapdoor.y;
frame(2);
ok(G.state === 'playing', 'the hatch keeps you in play');
ok(G.floorNum === 2, 'the hatch takes you to the next floor');
ok(G.player.items.length === itemsBefore + 1, 'items carry over between floors');
ok(G.room === G.floor.start, 'new floor starts in its start room');
ok(G.theme !== undefined && G.theme.name, 'the new floor has a theme');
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

/* ---- 9. coins, the shop, and the steal ----------------------------------- */
section('shop, coins and stealing');
{
  /* walk the player into the shop on a fresh floor */
  G.startRun();
  settle();
  const shop = G.floor.list.find(function (r) { return r.type === S.ROOM_SHOP; });
  ok(!!shop, 'the floor has a shop');

  if (shop) {
    G.room = shop;
    shop.visited = true;
    shop.spawnContents(G);
    G.player.x = S.ROOM_W / 2; G.player.y = S.ROOM_H * 0.75;
    frame(2);

    const forSale = shop.pickups.filter(function (pk) { return pk.kind === 'item' && pk.price > 0; });
    ok(forSale.length >= 2, 'the shop stocks priced items');
    ok(shop.npcs.some(function (n) { return n.who === 'shopkeeper'; }), 'a shopkeeper minds the shop');
    ok(shop.cleared, 'the shop is not a fight');

    /* too poor: the item stays put */
    const item0 = forSale[0];
    G.player.coins = 0;
    G.player.x = item0.x; G.player.y = item0.y;
    item0.spawnT = 1;
    frame(3);
    ok(shop.pickups.indexOf(item0) !== -1, 'you cannot take an item you cannot afford');

    /* paying for it works and the coins come off */
    G.player.coins = item0.price + 3;
    const owned0 = G.player.items.length;
    frame(3);
    ok(G.player.items.length === owned0 + 1, 'paying the price buys the item');
    ok(G.player.coins === 3, 'the price is deducted');

    /* stealing: keep the item, lose the shop, and the shopkeeper turns */
    const item1 = shop.pickups.find(function (pk) { return pk.kind === 'item' && pk.price > 0; });
    ok(!!item1, 'there is still something left to steal');
    if (item1) {
      const owned1 = G.player.items.length;
      const starsBefore = G.wanted.stars;
      G.player.heatResist = 0;     // the bought item may have been Sticky Fingers
      G.player.coins = 0;
      G.player.x = item1.x; G.player.y = item1.y;
      item1.spawnT = 1;
      press('ShiftLeft');
      frame(3);
      release('ShiftLeft');
      ok(G.player.items.length === owned1 + 1, 'the stolen item is yours');
      ok(shop.pickups.filter(function (pk) { return pk.kind === 'item'; }).length === 0,
        'every other item in the shop is gone');
      ok(!shop.npcs.some(function (n) { return n.who === 'shopkeeper'; }),
        'the shopkeeper stops being a shopkeeper');
      ok(shop.enemies.some(function (e) { return e.isShopkeeper; }), 'the shopkeeper comes after you');
      ok(G.wanted.stars > starsBefore, 'stealing raises the wanted level');
      ok(G.stats.crimes > 0, 'the theft is on the record');
    }
  }
}

/* ---- 10. bystanders, the law, and the wanted level ----------------------- */
section('bystanders and the police');
{
  G.startRun();
  settle();
  G.wanted.stars = 0;

  const bystander = new S.Innocent(S.ROOM_W * 0.4, S.ROOM_H * 0.4, 1);
  bystander.spawnT = 0;
  G.room.enemies.push(bystander);
  frame(2);
  ok(bystander.countsForClear === false, 'a bystander does not hold the room hostage');
  ok(G.room.cleared, 'the room stays clear with a bystander in it');
  ok(bystander.contactDamage === 0, 'a bystander cannot hurt you');

  const starsBefore = G.wanted.stars;
  const copsBefore = G.room.enemies.filter(function (e) { return e.isPolice; }).length;
  bystander.hurt(1, 0, 0, G);
  frame(2);
  ok(G.wanted.stars === starsBefore + 1, 'shooting a bystander costs exactly one star');
  const cops = G.room.enemies.filter(function (e) { return e.isPolice; });
  ok(cops.length - copsBefore >= 3 && cops.length - copsBefore <= 4,
    'three or four officers answer the call');
  ok(cops.every(function (c) { return c.countsForClear === false; }),
    'the police do not block clearing the room');
  ok(cops.every(function (c) { return typeof c.blocks !== 'function'; }),
    'no officer carries a shield any more');

  /* finishing off the same bystander is the same incident, not a new one */
  const afterAssault = G.wanted.stars;
  bystander.hurt(9999, 0, 0, G);
  frame(2);
  ok(G.wanted.stars === afterAssault, 'finishing it off does not cost a second star');

  if (cops.length) {
    ok(Math.abs(cops[0].fireRate - 2.3 / 3) < 0.02,
      "the police shoot at a third of the player's base fire rate");
    /* a whole firefight is one incident however many officers fall */
    const starsNow = G.wanted.stars;
    cops[0].hurt(99999, 0, 0, G);
    frame(2);
    ok(G.wanted.stars === starsNow + 1, 'killing an officer raises the heat once');
    const afterFirst = G.wanted.stars;
    for (let i = 1; i < cops.length; i++) { cops[i].hurt(99999, 0, 0, G); }
    frame(2);
    ok(G.wanted.stars === afterFirst, 'the rest of the squad is the same incident');
  }

  /* the five-star cap and the slow cool-down */
  for (let i = 0; i < 10; i++) G.wanted.crime(1, G);
  ok(G.wanted.stars === S.WANTED_MAX, 'the wanted level caps at five stars');
  ok(S.WANTED_MAX === 5 && Math.abs(S.WANTED_CHANCE_PER_STAR - 0.025) < 1e-9,
    'the odds are 2.5% per star');
  ok(G.wanted.rollForRoom && typeof G.wanted.rollForRoom === 'function',
    'patrols are rolled per room, not on a clock');

  const before = G.wanted.stars;
  G.wanted.update(60, G);        // a minute of lying low
  ok(G.wanted.stars < before, 'the wanted level cools off over time');

  /* the roll happens once on walking in, and never at zero stars */
  G.wanted.stars = 0;
  const quiet = G.room.enemies.length;
  for (let i = 0; i < 200; i++) G.wanted.rollForRoom(G);
  ok(G.room.enemies.length === quiet, 'at zero stars the police never show up');

  /* and with stars up, 200 rolls at 2.5% a star should bring somebody */
  G.wanted.stars = 5;
  let brought = 0;
  for (let i = 0; i < 300; i++) {
    G.room.enemies.length = 0;
    if (G.wanted.rollForRoom(G)) brought++;
  }
  ok(brought > 10 && brought < 120, 'five stars pulls a patrol now and then, not constantly');
  G.room.enemies.length = 0;
  G.wanted.stars = 0;
}

/* ---- 10b. soul hearts --------------------------------------------------- */
section('soul hearts');
{
  G.startRun();
  settle();
  const p = G.player;
  p.invuln = 0;
  p.health = p.maxHealth;
  p.soulHearts = 0;

  p.addSoul(2);
  ok(p.soulHearts === 2, 'a soul heart stacks on top of your red ones');
  ok(p.health === p.maxHealth, 'it does not touch your red health');

  p.takeDamage(1, 0, 0, G);
  ok(p.soulHearts === 1, 'damage eats the soul heart first');
  ok(p.health === p.maxHealth, 'red health is untouched while souls remain');

  p.invuln = 0;
  p.takeDamage(2, 0, 0, G);
  ok(p.soulHearts === 0, 'the soul heart is spent');
  ok(p.health === p.maxHealth - 1, 'the overflow carries into red health');

  p.soulHearts = 0;
  for (let i = 0; i < 20; i++) p.addSoul(2);
  ok(p.soulHearts === S.SOUL_MAX, 'soul hearts cap out');

  /* tinted rocks hand them out */
  p.soulHearts = 0;
  const room = G.room;
  room.rocks = [{ col: 5, row: 4, tinted: true }];
  room.invalidate();
  const pickupsBefore = room.pickups.length;
  room.breakRockAt(5.5 * S.TILE, 4.5 * S.TILE, 40);
  ok(room.rocks.length === 0, 'the tinted rock breaks like any other');
  ok(room.pickups.length === pickupsBefore + 1, 'and leaves something behind');
  const dropped = room.pickups[room.pickups.length - 1];
  ok(dropped.kind === 'soul', 'what it leaves is a soul heart');
  dropped.spawnT = 1;
  p.x = dropped.x; p.y = dropped.y;
  frame(3);
  ok(p.soulHearts === 2, 'and it can be picked up');
}

/* ---- 11. bombs, rocks and secret rooms ----------------------------------- */
section('bombs, rocks and secrets');
{
  G.startRun();
  settle();
  const p = G.player;
  p.invuln = 9999;

  /* a bomb clears rocks */
  const room = G.floor.list.find(function (r) { return r.rocks.length > 0; });
  if (room) {
    G.room = room; room.visited = true; room.spawnContents(G);
    killEnemies();
    const rock = room.rocks[0];
    const rocksBefore = room.rocks.length;
    p.bombs = 3;
    p.x = rock.col * S.TILE + S.TILE / 2;
    p.y = rock.row * S.TILE + S.TILE / 2 + 56;
    const bombsBefore = p.bombs;
    tap('KeyE');
    frame(2);
    ok(p.bombs === bombsBefore - 1, 'dropping a bomb spends one');
    ok(room.bombs.length === 1, 'the bomb lands on the floor');
    frame(150);
    ok(room.bombs.length === 0, 'the bomb goes off');
    ok(room.rocks.length < rocksBefore, 'the blast breaks nearby rocks');
  }

  /* bombing the right wall opens the secret room */
  const secret = G.floor.list.find(function (r) { return r.type === S.ROOM_SECRET; });
  ok(!!secret, 'a secret room is hidden on the floor');
  if (secret) {
    ok(!secret.discovered, 'the secret room starts undiscovered');
    let dir = -1;
    for (let d = 0; d < 4; d++) if (secret.doors[d] && secret.doorSecret[d]) { dir = d; break; }
    ok(dir >= 0, 'the secret room is walled in');
    if (dir >= 0) {
      const neighbour = G.floor.at(secret.gx + S.DIRS[dir].dx, secret.gy + S.DIRS[dir].dy);
      G.room = neighbour; neighbour.visited = true; neighbour.spawnContents(G);
      killEnemies();
      const spot = neighbour.doorPoint(S.OPPOSITE[dir]);
      G.explode(spot.x, spot.y, 100, 40, true, { bomb: true });
      frame(2);
      ok(!neighbour.doorSecret[S.OPPOSITE[dir]], 'the blast opens the sealed wall');
      ok(!secret.doorSecret[dir], 'and opens it from the other side too');
      ok(secret.discovered, 'the secret room is on the map now');

      /* and it can be walked into */
      G.player.invuln = 9999;
      const walked = goThroughDoor(S.OPPOSITE[dir]);
      ok(walked, 'the secret room can be entered once the wall is down');
      if (walked) {
        ok(G.room.pickups.some(function (pk) { return pk.kind === 'item'; }),
          'something worth finding is inside');
      }
    }
  }
}

/* ---- 12. hazards and reward rooms ---------------------------------------- */
section('hazards and reward rooms');
{
  G.startRun();
  settle();

  /* a pit is something you have to walk around */
  const pitRoom = G.floor.list.find(function (r) {
    return r.hazardDefs && r.hazardDefs.some(function (h) { return h.kind === 'pit'; });
  });
  if (pitRoom) {
    G.room = pitRoom; pitRoom.visited = true; pitRoom.spawnContents(G);
    killEnemies();
    const pit = pitRoom.hazards.find(function (h) { return h.blocks; });
    if (pit) {
      const r = pit.rect();
      G.player.invuln = 9999;
      G.player.x = r.x + r.w / 2; G.player.y = r.y - 40;
      press('KeyS');
      frame(60);
      release('KeyS');
      ok(G.player.y < r.y + r.h, 'the player cannot walk into a pit');
    }
  }

  /* spikes bite (they sit on a tile, not a pixel) */
  const spikes = new S.Spikes(S.DOOR_COL, S.DOOR_ROW);
  G.room.hazards.push(spikes);
  G.player.x = spikes.x; G.player.y = spikes.y;
  G.player.invuln = 0;
  G.player.health = 6;
  let guard2 = 0;
  while (G.player.health === 6 && guard2++ < 60 * 8) frame();
  ok(G.player.health < 6, 'standing on spikes costs health');
  G.room.hazards.length = 0;
  G.player.health = 6;
  G.player.invuln = 9999;

  /* the portals after a boss lead to a reward room with a way down */
  const devil = new S.Portal(S.ROOM_W / 2, S.ROOM_H / 2, 'devil');
  G.room.portals.push(devil);
  G.player.x = devil.x; G.player.y = devil.y;
  frame(3);
  settle();                       // the room fades in before anything ticks
  ok(G.room.type === S.ROOM_DEVIL, 'the portal leads into the devil room');
  ok(G.room.pickups.some(function (pk) { return pk.kind === 'item'; }), 'the devil has stock');
  const deal = G.room.pickups.find(function (pk) { return pk.kind === 'item'; });
  ok(deal && deal.heartCost === 2, 'devil deals cost heart containers, not coins');
  ok(!!G.room.trapdoor, 'there is a way down out of the devil room');

  /* paying in hearts */
  if (deal) {
    G.player.maxHealth = 8; G.player.health = 8;
    const maxBefore = G.player.maxHealth;
    const owned = G.player.items.length;
    G.player.x = deal.x; G.player.y = deal.y;
    deal.spawnT = 1;
    frame(3);
    ok(G.player.items.length === owned + 1, 'the deal goes through');
    ok(G.player.maxHealth === maxBefore - 2, 'it costs you a heart container');
  }
  G.startRun();
  settle();
}

/* ---- 12b. the roster ----------------------------------------------------- */
section('characters');
{
  ok(S.CHARACTERS.length >= 4, 'there is a roster to choose from');
  const ids = {};
  S.CHARACTERS.forEach(function (c) {
    ok(!ids[c.id], 'character ids are unique: ' + c.id);
    ids[c.id] = true;
    ok(typeof c.name === 'string' && c.name.length, c.id + ' has a name');
    ok(typeof c.blurb === 'string' && c.blurb.length > 10, c.id + ' says what it does');
    ok(typeof c.apply === 'function', c.id + ' can be applied to a player');

    const p = new S.Player(c);
    ok(p.maxHealth >= 2, c.id + ' starts with at least one heart');
    ok(p.health > 0 && p.health <= p.maxHealth, c.id + ' starts alive and not overfull');
    ok(p.damage > 0 && p.damage < 20, c.id + ' has a sane damage figure');
    ok(p.speed > 100 && p.speed < 400, c.id + ' moves at a sane speed');
    ok(p.fireRate > 0.5 && p.fireRate < 10, c.id + ' has a sane fire rate');
    ok(p.soulHearts <= S.SOUL_MAX, c.id + ' does not start over the soul cap');
    ok(p.character === c, c.id + ' remembers who it is');
  });

  /* each one is actually different from the baseline */
  const base = new S.Player(S.CHARACTERS[0]);
  for (let i = 1; i < S.CHARACTERS.length; i++) {
    const p = new S.Player(S.CHARACTERS[i]);
    const differs = p.maxHealth !== base.maxHealth || Math.abs(p.damage - base.damage) > 0.01 ||
      Math.abs(p.speed - base.speed) > 0.01 || Math.abs(p.fireRate - base.fireRate) > 0.01 ||
      p.soulHearts !== base.soulHearts || p.bombs !== base.bombs ||
      p.familiars.length !== base.familiars.length || !!p.fx.spectral !== !!base.fx.spectral;
    ok(differs, S.CHARACTERS[i].id + ' plays differently from the baseline');
  }

  /* the title screen scrolls through them and starts the chosen one */
  G.state = 'title';
  G.charIndex = 0;
  frame();
  tap('ArrowRight');
  frame();
  ok(G.charIndex === 1, 'right moves along the roster');
  tap('ArrowLeft'); frame();
  tap('ArrowLeft'); frame();
  ok(G.charIndex === S.CHARACTERS.length - 1, 'and it wraps round the other way');
  const chosen = S.characterAt(G.charIndex);
  tap('Enter');
  frame();
  ok(G.state === 'playing', 'ENTER starts the run');
  ok(G.player.character === chosen, 'the run starts as the character on screen');
  settle();
}

/* ---- 12c. the orchestra --------------------------------------------------- */
section('music');
{
  /* no audio device in here, so this checks the piece selection, not sound */
  ok(typeof S.Music.setTrack === 'function', 'there is a music engine');
  G.startRun(); settle();
  ok(S.Music.trackForRoom(G) === G.theme.id || S.Music.trackForRoom(G) === 'basement',
    'ordinary rooms play the floor theme');

  const shop = G.floor.list.find(function (r) { return r.type === S.ROOM_SHOP; });
  const treasure = G.floor.list.find(function (r) { return r.type === S.ROOM_TREASURE; });
  const secret = G.floor.list.find(function (r) { return r.type === S.ROOM_SECRET; });
  if (shop) { G.room = shop; ok(S.Music.trackForRoom(G) === 'shop', 'the shop has its own piece'); }
  if (treasure) { G.room = treasure; ok(S.Music.trackForRoom(G) === 'treasure', 'so does the treasure room'); }
  if (secret) { G.room = secret; ok(S.Music.trackForRoom(G) === 'secret', 'and the secret room'); }

  G.room = G.floor.boss;
  G.room.visited = true;
  G.room.spawnContents(G);
  ok(S.Music.trackForRoom(G) === 'boss', 'the boss gets its own piece while it lives');
  G.room.enemies.length = 0;
  ok(S.Music.trackForRoom(G) !== 'boss', 'and it stops once the boss is down');

  G.state = 'gameover';
  ok(S.Music.trackForRoom(G) === 'gameover', 'dying has its own piece');
  G.state = 'title';
  ok(S.Music.trackForRoom(G) === 'title', 'so does the title screen');
  G.state = 'playing';

  /* every piece the game can ask for must exist and be playable */
  const names = ['title', 'boss', 'shop', 'treasure', 'secret', 'devil', 'angel',
    'gameover', 'victory'];
  names.forEach(function (n) {
    S.Music.setTrack(n, true);
    ok(S.Music.trackName === n, n + ' is a real piece');
    ok(S.Music.track.bpm > 40 && S.Music.track.bpm < 200, n + ' has a sane tempo');
  });
  for (let i = 0; i < S.THEMES.length; i++) {
    S.Music.setTrack(S.THEMES[i].id, true);
    ok(S.Music.trackName === S.THEMES[i].id, S.THEMES[i].id + ' has a piece of its own');
  }
  G.startRun(); settle();
}

/* ---- 13. random-input soak ------------------------------------------------ */
section('random input soak (3 runs x ~40s each)');
const CODES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyE', 'ShiftLeft'];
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
      G.player.bombs = Math.max(G.player.bombs, 2);        // keep blowing things up
      G.player.coins = Math.max(G.player.coins, 4);        // and keep it able to shop
      /* clear rooms periodically so the walker actually roams the floor */
      if (i % 180 === 179 && G.state === 'playing' && !G.room.cleared) killEnemies();
      if (i % 600 === 599 && G.state === 'playing') G.wanted.crime(2, G);
      /* and now and then aim it at a door so transitions get exercised */
      if (i % 240 === 239 && G.state === 'playing' && G.room.cleared) {
        const open = [];
        for (let d = 0; d < 4; d++) if (G.room.doors[d] && !G.room.doorSecret[d]) open.push(d);
        if (open.length) {
          const d = open[Math.floor(Math.random() * open.length)];
          CODES.forEach(release);
          if (d === 0 || d === 2) G.player.x = S.ROOM_W / 2;
          else G.player.y = S.ROOM_H / 2;
          press({ 0: 'KeyW', 1: 'KeyD', 2: 'KeyS', 3: 'KeyA' }[d]);
        }
      }
      frame();
      if (G.state === 'victory') { tap('KeyR'); settle(); }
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
