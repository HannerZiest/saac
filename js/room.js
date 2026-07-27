/* =========================================================================
   room.js -- a single room: geometry, contents, update and rendering.

   Rooms are 15x9 tiles with a one-tile wall ring. A door can sit in the
   middle of each wall; doors only open once the room is cleared, which is
   what gates progress through the floor.
   ========================================================================= */

/* Stable pseudo-random in [0,1) from two integers -- used for wall/floor
   texture so decoration doesn't shimmer between frames. */
function hash2(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

class Room {
  constructor(gx, gy, type) {
    this.gx = gx;
    this.gy = gy;
    this.type = type || ROOM_NORMAL;

    this.doors = [false, false, false, false];   // is there a door in DIRS[i]?
    this.doorTo = [null, null, null, null];      // type of the room behind it

    this.visited = false;
    this.cleared = false;
    this.spawned = false;

    this.rocks = [];        // {col,row}
    this.enemyDefs = [];    // {type,col,row}
    this.itemDef = null;    // item object for treasure rooms

    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];

    this._solids = null;
    this._solidsOpen = null;
  }

  get key() { return this.gx + ',' + this.gy; }

  /* Doors are open when the room is clear of enemies. */
  get doorsOpen() { return this.cleared; }

  /* ---- geometry ------------------------------------------------------- */
  getSolids() {
    const open = this.doorsOpen;
    if (this._solids && this._solidsOpen === open) return this._solids;

    const s = [];
    const gapA = DOOR_COL * TILE;             // 448
    const gapB = (DOOR_COL + 1) * TILE;       // 512
    const gapC = DOOR_ROW * TILE;             // 256
    const gapD = (DOOR_ROW + 1) * TILE;       // 320

    /* north */
    if (this.doors[0] && open) {
      s.push(rect(0, 0, gapA, TILE));
      s.push(rect(gapB, 0, ROOM_W - gapB, TILE));
    } else s.push(rect(0, 0, ROOM_W, TILE));

    /* south */
    if (this.doors[2] && open) {
      s.push(rect(0, ROOM_H - TILE, gapA, TILE));
      s.push(rect(gapB, ROOM_H - TILE, ROOM_W - gapB, TILE));
    } else s.push(rect(0, ROOM_H - TILE, ROOM_W, TILE));

    /* west */
    if (this.doors[3] && open) {
      s.push(rect(0, 0, TILE, gapC));
      s.push(rect(0, gapD, TILE, ROOM_H - gapD));
    } else s.push(rect(0, 0, TILE, ROOM_H));

    /* east */
    if (this.doors[1] && open) {
      s.push(rect(ROOM_W - TILE, 0, TILE, gapC));
      s.push(rect(ROOM_W - TILE, gapD, TILE, ROOM_H - gapD));
    } else s.push(rect(ROOM_W - TILE, 0, TILE, ROOM_H));

    for (let i = 0; i < this.rocks.length; i++) {
      const r = this.rocks[i];
      s.push(rect(r.col * TILE, r.row * TILE, TILE, TILE));
    }

    this._solids = s;
    this._solidsOpen = open;
    return s;
  }

  /* Where the player stands when entering through door `dir`. */
  entryPoint(dir, radius) {
    const pad = TILE + radius + 8;
    switch (dir) {
      case 0: return { x: ROOM_W / 2, y: pad };
      case 1: return { x: ROOM_W - pad, y: ROOM_H / 2 };
      case 2: return { x: ROOM_W / 2, y: ROOM_H - pad };
      default: return { x: pad, y: ROOM_H / 2 };
    }
  }

  /* ---- contents ------------------------------------------------------- */
  spawnContents(game) {
    if (this.spawned) return;
    this.spawned = true;

    for (let i = 0; i < this.enemyDefs.length; i++) {
      const d = this.enemyDefs[i];
      this.enemies.push(makeEnemy(d.type, (d.col + 0.5) * TILE, (d.row + 0.5) * TILE, game.floorNum));
    }
    if (this.type === ROOM_BOSS) {
      this.enemies.push(new Boss(ROOM_W / 2, ROOM_H * 0.36, game.floorNum));
      game.shake(10);
    }
    if (this.itemDef) {
      this.pickups.push(new Pickup(ROOM_W / 2, ROOM_H / 2, 'item', this.itemDef));
    }
    if (this.enemies.length === 0) this.cleared = true;
  }

  /* ---- rendering ------------------------------------------------------ */
  drawFloorAndWalls(ctx) {
    const pal = this.floorPalette();

    for (let row = 0; row < ROOM_ROWS; row++) {
      for (let col = 0; col < ROOM_COLS; col++) {
        const x = col * TILE, y = row * TILE;
        const isWall = (col === 0 || row === 0 || col === ROOM_COLS - 1 || row === ROOM_ROWS - 1);
        const n = hash2(this.gx * 31 + col, this.gy * 17 + row);

        if (isWall) {
          /* stone blocks: two brick courses per tile with staggered seams */
          ctx.fillStyle = pal.wall;
          ctx.fillRect(x, y, TILE, TILE);
          ctx.fillStyle = 'rgba(255,255,255,' + (0.02 + n * 0.06).toFixed(3) + ')';
          ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
          ctx.fillStyle = pal.wallLine;
          ctx.fillRect(x, y + TILE / 2 - 1, TILE, 3);
          const off = ((row + col) % 2) ? TILE / 2 : 0;
          ctx.fillRect(x + off, y, 3, TILE / 2);
          ctx.fillRect(x + ((off + TILE / 2) % TILE), y + TILE / 2, 3, TILE / 2);
          ctx.fillStyle = 'rgba(255,255,255,0.07)';
          ctx.fillRect(x, y, TILE, 2);
          ctx.strokeStyle = 'rgba(0,0,0,0.4)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
        } else {
          ctx.fillStyle = ((col + row) % 2 === 0) ? pal.floorA : pal.floorB;
          ctx.fillRect(x, y, TILE, TILE);
          if (n > 0.82) {
            ctx.fillStyle = pal.speck;
            ctx.fillRect(x + 10 + n * 30, y + 12 + (1 - n) * 34, 4, 4);
          }
        }
      }
    }

    /* inner shadow around the wall ring for a bit of depth */
    ctx.save();
    const g = ctx.createLinearGradient(0, TILE, 0, TILE + 26);
    g.addColorStop(0, 'rgba(0,0,0,0.32)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(TILE, TILE, ROOM_W - TILE * 2, 26);
    ctx.restore();

    this.drawRocks(ctx, pal);
    this.drawDoors(ctx, pal);
  }

  floorPalette() {
    if (this.type === ROOM_BOSS) {
      return { floorA: '#341c20', floorB: '#2d171b', wall: '#5c3239', wallLine: '#331a1f', speck: '#48252b' };
    }
    if (this.type === ROOM_TREASURE) {
      return { floorA: '#37301f', floorB: '#302a1b', wall: '#6b5b35', wallLine: '#3d3320', speck: '#4c4229' };
    }
    return { floorA: '#332c28', floorB: '#2d2723', wall: '#5b4e46', wallLine: '#332c27', speck: '#463c35' };
  }

  drawRocks(ctx, pal) {
    for (let i = 0; i < this.rocks.length; i++) {
      const r = this.rocks[i];
      const x = r.col * TILE, y = r.row * TILE;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(x + 6, y + 12, TILE - 12, TILE - 12);
      ctx.fillStyle = '#6a5d55';
      roundRect(ctx, x + 5, y + 5, TILE - 10, TILE - 12, 8);
      ctx.fill();
      ctx.fillStyle = '#7d6f66';
      roundRect(ctx, x + 10, y + 9, TILE - 26, TILE - 30, 6);
      ctx.fill();
      ctx.strokeStyle = '#3d332e';
      ctx.lineWidth = 2;
      roundRect(ctx, x + 5, y + 5, TILE - 10, TILE - 12, 8);
      ctx.stroke();
    }
  }

  drawDoors(ctx, pal) {
    for (let d = 0; d < 4; d++) {
      if (!this.doors[d]) continue;
      const horizontal = (d === 0 || d === 2);
      const w = horizontal ? TILE : TILE;
      const x = horizontal ? DOOR_COL * TILE : (d === 1 ? ROOM_W - TILE : 0);
      const y = horizontal ? (d === 0 ? 0 : ROOM_H - TILE) : DOOR_ROW * TILE;

      const to = this.doorTo[d];
      let frame = '#5a4c44', panel = '#8d7a6b';
      if (to === ROOM_BOSS) { frame = '#5e1f26'; panel = '#a8323d'; }
      else if (to === ROOM_TREASURE) { frame = '#6b5a1e'; panel = '#d4b23f'; }

      /* frame */
      ctx.fillStyle = frame;
      ctx.fillRect(x, y, w, TILE);

      if (this.doorsOpen) {
        /* dark opening with a hint of the corridor beyond */
        ctx.fillStyle = '#0c0a0d';
        ctx.fillRect(x + 6, y + 6, w - 12, TILE - 12);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(x + 12, y + 12, w - 24, TILE - 24);
      } else {
        /* two closed slabs */
        ctx.fillStyle = panel;
        if (horizontal) {
          ctx.fillRect(x + 4, y + 6, w / 2 - 6, TILE - 12);
          ctx.fillRect(x + w / 2 + 2, y + 6, w / 2 - 6, TILE - 12);
        } else {
          ctx.fillRect(x + 6, y + 4, w - 12, TILE / 2 - 6);
          ctx.fillRect(x + 6, y + TILE / 2 + 2, w - 12, TILE / 2 - 6);
        }
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        if (horizontal) ctx.fillRect(x + w / 2 - 2, y + 6, 4, TILE - 12);
        else ctx.fillRect(x + 6, y + TILE / 2 - 2, w - 12, 4);
        /* keyhole-ish stud */
        fillCircle(ctx, x + w / 2, y + TILE / 2, 5, frame);
      }

      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, TILE - 2);
    }
  }

  /* ---- per-frame ------------------------------------------------------ */
  update(dt, game) {
    for (let i = 0; i < this.pickups.length; i++) this.pickups[i].update(dt);
  }

  drawEntities(ctx, game) {
    for (let i = 0; i < this.pickups.length; i++) this.pickups[i].draw(ctx);
    for (let i = 0; i < this.projectiles.length; i++) this.projectiles[i].draw(ctx);
    /* sort by y so overlapping actors look layered */
    const actors = this.enemies.slice().sort(function (a, b) { return a.y - b.y; });
    for (let i = 0; i < actors.length; i++) actors[i].draw(ctx, game);
  }
}
