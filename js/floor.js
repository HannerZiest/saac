/* =========================================================================
   floor.js -- procedural floor layout.

   Rooms are placed on a 9x9 grid by random accretion: a new room may only
   be attached to a cell that touches exactly one existing room. That keeps
   the layout a tree (no loops, everything reachable) and produces the
   branchy shapes Isaac floors have.

   The dead end furthest from the start becomes the boss room; another dead
   end becomes the treasure room.
   ========================================================================= */

const FLOOR_GRID = 9;

class FloorMap {
  constructor(num) {
    this.num = num;
    this.rooms = {};        // "gx,gy" -> Room
    this.list = [];
    this.start = null;
    this.boss = null;
    this.treasure = null;
  }

  add(room) {
    this.rooms[room.key] = room;
    this.list.push(room);
  }

  at(gx, gy) { return this.rooms[gx + ',' + gy] || null; }

  /* Bounding box of the used part of the grid (for the minimap). */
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
  for (let d = 0; d < 4; d++) {
    if (floor.at(gx + DIRS[d].dx, gy + DIRS[d].dy)) n++;
  }
  return n;
}

/* One layout attempt; returns null when the shape is not usable. */
function tryLayout(num) {
  const floor = new FloorMap(num);
  const target = clamp(7 + num * 2 + randInt(0, 2), 7, 18);

  const start = new Room(4, 4, ROOM_START);
  floor.add(start);
  floor.start = start;

  let guard = 0;
  while (floor.list.length < target && guard < 4000) {
    guard++;
    const src = choice(floor.list);
    const d = randInt(0, 3);
    const nx = src.gx + DIRS[d].dx;
    const ny = src.gy + DIRS[d].dy;
    if (nx < 0 || ny < 0 || nx >= FLOOR_GRID || ny >= FLOOR_GRID) continue;
    if (floor.at(nx, ny)) continue;
    if (neighbourCount(floor, nx, ny) > 1) continue;   // keeps the map a tree
    if (Math.random() < 0.3) continue;                 // ragged, branchy shapes
    floor.add(new Room(nx, ny, ROOM_NORMAL));
  }

  if (floor.list.length < 6) return null;

  /* Doors between orthogonally adjacent rooms. */
  for (let i = 0; i < floor.list.length; i++) {
    const r = floor.list[i];
    for (let d = 0; d < 4; d++) {
      r.doors[d] = !!floor.at(r.gx + DIRS[d].dx, r.gy + DIRS[d].dy);
    }
  }

  /* Breadth-first distance from the start room. */
  const distMap = {};
  distMap[start.key] = 0;
  const queue = [start];
  while (queue.length) {
    const r = queue.shift();
    for (let d = 0; d < 4; d++) {
      if (!r.doors[d]) continue;
      const n = floor.at(r.gx + DIRS[d].dx, r.gy + DIRS[d].dy);
      if (n && distMap[n.key] === undefined) {
        distMap[n.key] = distMap[r.key] + 1;
        queue.push(n);
      }
    }
  }
  if (Object.keys(distMap).length !== floor.list.length) return null;  // paranoia

  const deadEnds = floor.list.filter(function (r) {
    return r !== start && r.doors.filter(Boolean).length === 1;
  }).sort(function (a, b) { return distMap[b.key] - distMap[a.key]; });

  if (deadEnds.length < 2) return null;

  floor.boss = deadEnds[0];
  floor.boss.type = ROOM_BOSS;

  /* Treasure room: another dead end, as far from the boss as we can get. */
  const rest = deadEnds.slice(1).filter(function (r) { return distMap[r.key] >= 1; });
  floor.treasure = rest.length ? rest[Math.floor(rest.length / 2)] : null;
  if (floor.treasure) floor.treasure.type = ROOM_TREASURE;

  /* Now that types are final, record what is behind each door. */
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

/* ---- room contents ------------------------------------------------------ */

/* Interior cells that are never blocked, so every door stays reachable. */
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

function buildRockLayout() {
  const rocks = [];
  const pattern = randInt(0, 4);
  const put = function (c, r) {
    if (c < 1 || c > ROOM_COLS - 2 || r < 1 || r > ROOM_ROWS - 2) return;
    if (isLaneCell(c, r)) return;
    for (let i = 0; i < rocks.length; i++) if (rocks[i].col === c && rocks[i].row === r) return;
    rocks.push({ col: c, row: r });
  };

  if (pattern === 0) {
    /* open room */
  } else if (pattern === 1) {
    /* four pillars */
    put(4, 2); put(10, 2); put(4, 6); put(10, 6);
  } else if (pattern === 2) {
    /* corner clusters */
    put(2, 2); put(3, 2); put(2, 3);
    put(12, 2); put(11, 2); put(12, 3);
    put(2, 6); put(3, 6); put(2, 5);
    put(12, 6); put(11, 6); put(12, 5);
  } else if (pattern === 3) {
    /* two walls flanking the centre */
    for (let r = 2; r <= 6; r++) { put(5, r); put(9, r); }
  } else {
    /* scatter */
    const n = randInt(3, 7);
    for (let i = 0; i < n; i++) put(randInt(1, ROOM_COLS - 2), randInt(1, ROOM_ROWS - 2));
  }
  return rocks;
}

function populateRoom(room, floorNum) {
  if (room.type === ROOM_START) { room.cleared = true; return; }

  if (room.type === ROOM_TREASURE) {
    room.cleared = true;
    room.itemDef = null;   // assigned by the game so item rolls stay unique
    return;
  }

  if (room.type === ROOM_BOSS) return;  // boss is spawned by the room itself

  room.rocks = buildRockLayout();

  /* Free cells for enemies: no rocks, not next to a doorway, not dead centre. */
  const free = [];
  for (let col = 1; col <= ROOM_COLS - 2; col++) {
    for (let row = 1; row <= ROOM_ROWS - 2; row++) {
      if (nearDoorway(col, row)) continue;
      if (Math.abs(col - DOOR_COL) <= 1 && Math.abs(row - DOOR_ROW) <= 1) continue;
      let blocked = false;
      for (let i = 0; i < room.rocks.length; i++) {
        if (room.rocks[i].col === col && room.rocks[i].row === row) { blocked = true; break; }
      }
      if (!blocked) free.push({ col: col, row: row });
    }
  }
  shuffle(free);

  const pool = enemyPoolForFloor(floorNum);
  const count = Math.min(free.length, randInt(2, Math.min(6, 3 + floorNum)));
  for (let i = 0; i < count; i++) {
    room.enemyDefs.push({ type: choice(pool), col: free[i].col, row: free[i].row });
  }

  /* The odd room has a heart lying around. */
  if (chance(0.16)) {
    const spot = free[count % Math.max(1, free.length)] || { col: DOOR_COL, row: DOOR_ROW };
    room.pickups.push(new Pickup((spot.col + 0.5) * TILE, (spot.row + 0.5) * TILE,
      chance(0.35) ? 'full' : 'half'));
  }
}

/* Public entry point: build a complete, populated floor. */
function generateFloor(num) {
  let floor = null;
  for (let attempt = 0; attempt < 80 && !floor; attempt++) floor = tryLayout(num);
  if (!floor) {
    /* Extremely unlikely; build a tiny guaranteed-valid fallback line of rooms. */
    floor = new FloorMap(num);
    const a = new Room(4, 4, ROOM_START);
    const b = new Room(5, 4, ROOM_NORMAL);
    const c = new Room(6, 4, ROOM_BOSS);
    const t = new Room(4, 3, ROOM_TREASURE);
    [a, b, c, t].forEach(function (r) { floor.add(r); });
    a.doors[1] = true; a.doors[0] = true;
    b.doors[3] = true; b.doors[1] = true;
    c.doors[3] = true;
    t.doors[2] = true;
    a.doorTo[1] = ROOM_NORMAL; a.doorTo[0] = ROOM_TREASURE;
    b.doorTo[3] = ROOM_START; b.doorTo[1] = ROOM_BOSS;
    c.doorTo[3] = ROOM_NORMAL;
    t.doorTo[2] = ROOM_START;
    floor.start = a; floor.boss = c; floor.treasure = t;
    floor.distances = { '4,4': 0, '5,4': 1, '6,4': 2, '4,3': 1 };
  }

  for (let i = 0; i < floor.list.length; i++) populateRoom(floor.list[i], num);
  return floor;
}
