/* =========================================================================
   floor.js -- procedural floor layout and room population.

   Rooms grow outward from the start by random accretion (a candidate cell
   is only accepted if it touches exactly one existing room), which keeps
   the map a tree. Then the special rooms are placed:

     boss      the dead end furthest from the start
     treasure  another dead end
     shop      another dead end, or a far normal room
     secret    an empty cell touching two or more rooms, with no visible
               doors -- you have to bomb a wall to find it
   ========================================================================= */

const FLOOR_GRID = 9;

class FloorMap {
  constructor(num, theme) {
    this.num = num;
    this.theme = theme;
    this.rooms = {};
    this.list = [];
    this.start = null;
    this.boss = null;
    this.treasure = null;
    this.shop = null;
    this.secret = null;
    this.bossDefeated = false;
  }

  add(room) { this.rooms[room.key] = room; this.list.push(room); }
  at(gx, gy) { return this.rooms[gx + ',' + gy] || null; }

  bounds() {
    let minX = 99, minY = 99, maxX = -99, maxY = -99;
    for (let i = 0; i < this.list.length; i++) {
      const r = this.list[i];
      if (r.gx < minX) minX = r.gx;
      if (r.gy < minY) minY = r.gy;
      if (r.gx > maxX) maxX = r.gx;
      if (r.gy > maxY) maxY = r.gy;
    }
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  clearedCount() {
    let n = 0;
    for (let i = 0; i < this.list.length; i++) if (this.list[i].cleared) n++;
    return n;
  }
}

function neighbourCount(floor, gx, gy) {
  let n = 0;
  for (let d = 0; d < 4; d++) if (floor.at(gx + DIRS[d].dx, gy + DIRS[d].dy)) n++;
  return n;
}

function tryLayout(num, theme) {
  const floor = new FloorMap(num, theme);
  const target = clamp(8 + num * 2 + randInt(0, 2), 8, 19);

  const start = new Room(4, 4, ROOM_START);
  floor.add(start);
  floor.start = start;

  let guard = 0;
  while (floor.list.length < target && guard < 4000) {
    guard++;
    const src = choice(floor.list);
    const d = randInt(0, 3);
    const nx = src.gx + DIRS[d].dx, ny = src.gy + DIRS[d].dy;
    if (nx < 0 || ny < 0 || nx >= FLOOR_GRID || ny >= FLOOR_GRID) continue;
    if (floor.at(nx, ny)) continue;
    if (neighbourCount(floor, nx, ny) > 1) continue;
    if (Math.random() < 0.3) continue;
    floor.add(new Room(nx, ny, ROOM_NORMAL));
  }
  if (floor.list.length < 7) return null;

  for (let i = 0; i < floor.list.length; i++) {
    const r = floor.list[i];
    for (let d = 0; d < 4; d++) r.doors[d] = !!floor.at(r.gx + DIRS[d].dx, r.gy + DIRS[d].dy);
  }

  /* distances from the start */
  const distMap = {};
  distMap[start.key] = 0;
  const queue = [start];
  while (queue.length) {
    const r = queue.shift();
    for (let d = 0; d < 4; d++) {
      if (!r.doors[d]) continue;
      const n = floor.at(r.gx + DIRS[d].dx, r.gy + DIRS[d].dy);
      if (n && distMap[n.key] === undefined) { distMap[n.key] = distMap[r.key] + 1; queue.push(n); }
    }
  }
  if (Object.keys(distMap).length !== floor.list.length) return null;

  const deadEnds = floor.list.filter(function (r) {
    return r !== start && r.doors.filter(Boolean).length === 1;
  }).sort(function (a, b) { return distMap[b.key] - distMap[a.key]; });
  if (deadEnds.length < 3) return null;

  floor.boss = deadEnds[0];
  floor.boss.type = ROOM_BOSS;
  floor.boss.bossKind = pickBossKind(theme);

  floor.treasure = deadEnds[1];
  floor.treasure.type = ROOM_TREASURE;

  floor.shop = deadEnds[2];
  floor.shop.type = ROOM_SHOP;

  /* --- secret room: an empty cell touching as many rooms as possible --- */
  const candidates = [];
  for (let gx = 0; gx < FLOOR_GRID; gx++) {
    for (let gy = 0; gy < FLOOR_GRID; gy++) {
      if (floor.at(gx, gy)) continue;
      let touching = 0, touchesBoss = false;
      for (let d = 0; d < 4; d++) {
        const n = floor.at(gx + DIRS[d].dx, gy + DIRS[d].dy);
        if (n) { touching++; if (n.type === ROOM_BOSS) touchesBoss = true; }
      }
      if (touching >= 2 && !touchesBoss) candidates.push({ gx: gx, gy: gy, t: touching });
    }
  }
  if (candidates.length) {
    candidates.sort(function (a, b) { return b.t - a.t; });
    const pickFrom = candidates.filter(function (c) { return c.t === candidates[0].t; });
    const c = choice(pickFrom);
    const secret = new Room(c.gx, c.gy, ROOM_SECRET);
    secret.discovered = false;
    floor.add(secret);
    floor.secret = secret;
    for (let d = 0; d < 4; d++) {
      const n = floor.at(c.gx + DIRS[d].dx, c.gy + DIRS[d].dy);
      if (!n) continue;
      secret.doors[d] = true; secret.doorSecret[d] = true;
      n.doors[OPPOSITE[d]] = true; n.doorSecret[OPPOSITE[d]] = true;
    }
    distMap[secret.key] = 99;
  }

  for (let i = 0; i < floor.list.length; i++) {
    const r = floor.list[i];
    for (let d = 0; d < 4; d++) {
      const n = r.doors[d] ? floor.at(r.gx + DIRS[d].dx, r.gy + DIRS[d].dy) : null;
      r.doorTo[d] = n ? n.type : null;
    }
  }

  floor.distances = distMap;
  return floor;
}

/* ---- room contents ----------------------------------------------------- */
function isLaneCell(col, row) { return col === DOOR_COL || row === DOOR_ROW; }

function nearDoorway(col, row) {
  const spots = [
    { c: DOOR_COL, r: 1 }, { c: DOOR_COL, r: ROOM_ROWS - 2 },
    { c: 1, r: DOOR_ROW }, { c: ROOM_COLS - 2, r: DOOR_ROW }
  ];
  for (let i = 0; i < spots.length; i++) {
    if (Math.abs(col - spots[i].c) <= 1 && Math.abs(row - spots[i].r) <= 1) return true;
  }
  return false;
}

/* Now and then one rock in a room is veined with something blue. Bomb it
   open and it gives up a soul heart. */
function tintARock(room, odds) {
  if (!room.rocks.length || !chance(odds)) return;
  room.rocks[randInt(0, room.rocks.length - 1)].tinted = true;
}

function buildRockLayout() {
  const rocks = [];
  const pattern = randInt(0, 5);
  const put = function (c, r) {
    if (c < 1 || c > ROOM_COLS - 2 || r < 1 || r > ROOM_ROWS - 2) return;
    if (isLaneCell(c, r)) return;
    for (let i = 0; i < rocks.length; i++) if (rocks[i].col === c && rocks[i].row === r) return;
    rocks.push({ col: c, row: r, tinted: false });
  };

  if (pattern === 0) { /* open */ }
  else if (pattern === 1) { put(4, 2); put(10, 2); put(4, 6); put(10, 6); }
  else if (pattern === 2) {
    put(2, 2); put(3, 2); put(2, 3); put(12, 2); put(11, 2); put(12, 3);
    put(2, 6); put(3, 6); put(2, 5); put(12, 6); put(11, 6); put(12, 5);
  } else if (pattern === 3) { for (let r = 2; r <= 6; r++) { put(5, r); put(9, r); } }
  else if (pattern === 4) {
    for (let c = 3; c <= 11; c++) { put(c, 2); put(c, 6); }
  } else {
    const n = randInt(3, 8);
    for (let i = 0; i < n; i++) put(randInt(1, ROOM_COLS - 2), randInt(1, ROOM_ROWS - 2));
  }
  return rocks;
}

function buildTorches(room) {
  const t = [];
  const cols = shuffle([2, 4, 6, 8, 10, 12]).slice(0, randInt(2, 3));
  for (let i = 0; i < cols.length; i++) {
    if (cols[i] === DOOR_COL) continue;
    t.push({ x: (cols[i] + 0.5) * TILE, y: TILE - 4 });
  }
  if (chance(0.5)) t.push({ x: TILE - 4, y: (randInt(2, 6) + 0.5) * TILE });
  if (chance(0.5)) t.push({ x: ROOM_W - TILE + 4, y: (randInt(2, 6) + 0.5) * TILE });
  return t;
}

function freeCells(room, opts) {
  const o = opts || {};
  const free = [];
  for (let col = 1; col <= ROOM_COLS - 2; col++) {
    for (let row = 1; row <= ROOM_ROWS - 2; row++) {
      if (!o.allowDoorway && nearDoorway(col, row)) continue;
      if (!o.allowCentre && Math.abs(col - DOOR_COL) <= 1 && Math.abs(row - DOOR_ROW) <= 1) continue;
      if (o.noLanes && isLaneCell(col, row)) continue;
      let blocked = false;
      for (let i = 0; i < room.rocks.length; i++) {
        if (room.rocks[i].col === col && room.rocks[i].row === row) { blocked = true; break; }
      }
      for (let i = 0; i < room.hazardDefs.length && !blocked; i++) {
        if (room.hazardDefs[i].col === col && room.hazardDefs[i].row === row) blocked = true;
      }
      if (!blocked) free.push({ col: col, row: row });
    }
  }
  return shuffle(free);
}

function addHazards(room, theme, floorNum) {
  const roll = Math.random();
  const budget = roll < 0.34 ? 0 : (roll < 0.72 ? 1 : 2);
  for (let b = 0; b < budget; b++) {
    const kind = choice(theme.hazards);
    if (kind === 'pit') {
      /* a connected blob of pits, never on the lanes */
      const spots = freeCells(room, { noLanes: true });
      const n = randInt(3, 7);
      let cur = spots[0];
      for (let i = 0; i < n && cur; i++) {
        room.hazardDefs.push({ kind: 'pit', col: cur.col, row: cur.row });
        const next = spots.find(function (s) {
          return Math.abs(s.col - cur.col) + Math.abs(s.row - cur.row) === 1 &&
            !room.hazardDefs.some(function (h) { return h.col === s.col && h.row === s.row; });
        });
        cur = next;
      }
    } else if (kind === 'dart') {
      const n = randInt(1, 2);
      for (let i = 0; i < n; i++) {
        if (chance(0.5)) {
          const row = choice([1, 2, 3, 5, 6, 7]);
          const side = chance(0.5) ? 0 : ROOM_COLS - 1;
          room.hazardDefs.push({ kind: 'dart', col: side, row: row, dir: side === 0 ? 1 : 3 });
        } else {
          const col = choice([2, 3, 4, 5, 9, 10, 11, 12]);
          const side = chance(0.5) ? 0 : ROOM_ROWS - 1;
          room.hazardDefs.push({ kind: 'dart', col: col, row: side, dir: side === 0 ? 2 : 0 });
        }
      }
    } else {
      const spots = freeCells(room, {});
      const n = kind === 'fire' ? randInt(1, 3) : randInt(2, 5);
      for (let i = 0; i < n && i < spots.length; i++) {
        room.hazardDefs.push({ kind: kind, col: spots[i].col, row: spots[i].row });
      }
    }
  }
}

function populateRoom(room, floor, player) {
  const owned = player ? player.items : [];
  const theme = floor.theme;
  const floorNum = floor.num;
  room.torches = buildTorches(room);

  if (room.type === ROOM_START) {
    room.cleared = true;
    room.npcDefs = [
      { x: ROOM_W * 0.3, y: ROOM_H * 0.34, who: 'owen' },
      { x: ROOM_W * 0.7, y: ROOM_H * 0.34, who: 'michael' }
    ];
    return;
  }

  if (room.type === ROOM_TREASURE) {
    room.cleared = true;
    room.itemDefs = [{ x: ROOM_W / 2, y: ROOM_H / 2, item: pickItem(owned, 'treasure') }];
    if (chance(0.4)) room.rocks = buildRockLayout().slice(0, 4);
    tintARock(room, 0.14);
    return;
  }

  if (room.type === ROOM_SHOP) {
    room.cleared = true;
    room.npcDefs = [{ x: ROOM_W / 2, y: ROOM_H * 0.26, who: 'shopkeeper' }];
    const stock = [];
    stock.push({ item: pickItem(owned, 'shop'), price: randInt(7, 12) });
    stock.push({ item: pickItem(owned.concat([stock[0].item]), 'treasure'), price: randInt(10, 16) });
    stock.push({ item: ITEMS_BY_ID[chance(0.5) ? 'bomb-bag' : 'lucky-penny'], price: randInt(5, 9) });
    for (let i = 0; i < stock.length; i++) {
      room.itemDefs.push({
        x: ROOM_W * (0.3 + i * 0.2), y: ROOM_H * 0.58,
        item: stock[i].item, price: stock[i].price
      });
    }
    return;
  }

  if (room.type === ROOM_SECRET) {
    room.cleared = true;
    room.itemDefs = [{ x: ROOM_W / 2, y: ROOM_H / 2, item: pickItem(owned, 'secret') }];
    room.torches = [];
    return;
  }

  if (room.type === ROOM_BOSS) {
    room.torches = buildTorches(room);
    return;
  }

  /* ---- normal room ---- */
  room.rocks = buildRockLayout();
  tintARock(room, 0.2);
  addHazards(room, theme, floorNum);

  const free = freeCells(room, {});
  const pool = enemyPoolForFloor(floorNum, theme);
  const count = Math.min(free.length, randInt(2, Math.min(7, 3 + floorNum)));
  let idx = 0;
  for (let i = 0; i < count; i++) {
    room.enemyDefs.push({ type: choice(pool), col: free[idx].col, row: free[idx].row });
    idx++;
  }

  /* innocents: bystanders. shooting one is on you. */
  if (chance(0.3) && idx < free.length) {
    const n = randInt(1, 2);
    for (let i = 0; i < n && idx < free.length; i++) {
      room.enemyDefs.push({ type: 'innocent', col: free[idx].col, row: free[idx].row });
      idx++;
    }
  }

  /* loose change and the occasional heart */
  if (chance(0.5) && idx < free.length) {
    const spot = free[idx++];
    room.pickups.push(new Pickup((spot.col + 0.5) * TILE, (spot.row + 0.5) * TILE,
      chance(0.3) ? (chance(0.35) ? 'full' : 'half') : 'coin'));
  }
}

function generateFloor(num, player) {
  const theme = themeForFloor(num);
  let floor = null;
  for (let attempt = 0; attempt < 90 && !floor; attempt++) floor = tryLayout(num, theme);

  if (!floor) {
    /* a guaranteed-valid fallback line of rooms */
    floor = new FloorMap(num, theme);
    const a = new Room(4, 4, ROOM_START), b = new Room(5, 4, ROOM_NORMAL);
    const c = new Room(6, 4, ROOM_BOSS), t = new Room(4, 3, ROOM_TREASURE);
    const s = new Room(4, 5, ROOM_SHOP);
    [a, b, c, t, s].forEach(function (r) { floor.add(r); });
    a.doors[1] = a.doors[0] = a.doors[2] = true;
    b.doors[3] = b.doors[1] = true;
    c.doors[3] = true; t.doors[2] = true; s.doors[0] = true;
    a.doorTo[1] = ROOM_NORMAL; a.doorTo[0] = ROOM_TREASURE; a.doorTo[2] = ROOM_SHOP;
    b.doorTo[3] = ROOM_START; b.doorTo[1] = ROOM_BOSS;
    c.doorTo[3] = ROOM_NORMAL; t.doorTo[2] = ROOM_START; s.doorTo[0] = ROOM_START;
    c.bossKind = pickBossKind(theme);
    floor.start = a; floor.boss = c; floor.treasure = t; floor.shop = s;
    floor.distances = { '4,4': 0, '5,4': 1, '6,4': 2, '4,3': 1, '4,5': 1 };
  }

  for (let i = 0; i < floor.list.length; i++) populateRoom(floor.list[i], floor, player);
  return floor;
}
