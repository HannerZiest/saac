/* =========================================================================
   room.js -- one room: geometry, contents, update and rendering.

   15x9 tiles with a one-tile wall ring. Doors sit in the middle of each
   wall and only open when the room is clear. A secret door looks exactly
   like wall until a bomb goes off next to it.
   ========================================================================= */

class Room {
  constructor(gx, gy, type) {
    this.gx = gx; this.gy = gy;
    this.type = type || ROOM_NORMAL;

    this.doors = [false, false, false, false];
    this.doorTo = [null, null, null, null];
    this.doorSecret = [false, false, false, false];   // hidden until bombed

    this.visited = false;
    this.cleared = false;
    this.spawned = false;
    this.mapped = false;
    this.discovered = type !== ROOM_SECRET;

    /* generated content */
    this.rocks = [];
    this.hazardDefs = [];
    this.enemyDefs = [];
    this.itemDefs = [];
    this.npcDefs = [];
    this.torches = [];
    this.bossKind = null;

    /* live content */
    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.hazards = [];
    this.bombs = [];
    this.shells = [];
    this.beams = [];
    this.npcs = [];
    this.decals = [];
    this.trapdoor = null;
    this.portals = [];

    this._solids = null;
    this._solidsOpen = null;
    this._blockers = null;
  }

  get key() { return this.gx + ',' + this.gy; }
  get doorsOpen() { return this.cleared; }

  invalidate() { this._solids = null; this._blockers = null; }

  /* ---- geometry ------------------------------------------------------- */
  getSolids() {
    const open = this.doorsOpen;
    if (this._solids && this._solidsOpen === open) return this._solids;

    const s = [];
    const gapA = DOOR_COL * TILE, gapB = (DOOR_COL + 1) * TILE;
    const gapC = DOOR_ROW * TILE, gapD = (DOOR_ROW + 1) * TILE;
    const passable = (d) => this.doors[d] && open && !this.doorSecret[d];

    if (passable(0)) { s.push(rect(0, 0, gapA, TILE)); s.push(rect(gapB, 0, ROOM_W - gapB, TILE)); }
    else s.push(rect(0, 0, ROOM_W, TILE));

    if (passable(2)) { s.push(rect(0, ROOM_H - TILE, gapA, TILE)); s.push(rect(gapB, ROOM_H - TILE, ROOM_W - gapB, TILE)); }
    else s.push(rect(0, ROOM_H - TILE, ROOM_W, TILE));

    if (passable(3)) { s.push(rect(0, 0, TILE, gapC)); s.push(rect(0, gapD, TILE, ROOM_H - gapD)); }
    else s.push(rect(0, 0, TILE, ROOM_H));

    if (passable(1)) { s.push(rect(ROOM_W - TILE, 0, TILE, gapC)); s.push(rect(ROOM_W - TILE, gapD, TILE, ROOM_H - gapD)); }
    else s.push(rect(ROOM_W - TILE, 0, TILE, ROOM_H));

    for (let i = 0; i < this.rocks.length; i++) {
      const r = this.rocks[i];
      s.push(rect(r.col * TILE, r.row * TILE, TILE, TILE));
    }

    this._solids = s;
    this._solidsOpen = open;
    this._blockers = null;
    return s;
  }

  /* Solids plus pits: what anything walking has to go around. */
  getBlockers() {
    this.getSolids();
    if (this._blockers) return this._blockers;
    const b = this._solids.slice();
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      if (h.blocks) b.push(h.rect());
    }
    this._blockers = b;
    return b;
  }

  blockedAt(x, y, r) {
    const b = this.getBlockers();
    for (let i = 0; i < b.length; i++) if (circleHitsRect(x, y, r, b[i])) return true;
    return false;
  }

  entryPoint(dir, radius) {
    const pad = TILE + radius + 8;
    switch (dir) {
      case 0: return { x: ROOM_W / 2, y: pad };
      case 1: return { x: ROOM_W - pad, y: ROOM_H / 2 };
      case 2: return { x: ROOM_W / 2, y: ROOM_H - pad };
      default: return { x: pad, y: ROOM_H / 2 };
    }
  }

  /* Middle of a door tile, in room space. */
  doorPoint(dir) {
    switch (dir) {
      case 0: return { x: ROOM_W / 2, y: TILE * 0.5 };
      case 1: return { x: ROOM_W - TILE * 0.5, y: ROOM_H / 2 };
      case 2: return { x: ROOM_W / 2, y: ROOM_H - TILE * 0.5 };
      default: return { x: TILE * 0.5, y: ROOM_H / 2 };
    }
  }

  /* ---- contents ------------------------------------------------------- */
  spawnContents(game) {
    if (this.spawned) return;
    this.spawned = true;

    for (let i = 0; i < this.enemyDefs.length; i++) {
      const d = this.enemyDefs[i];
      const e = d.type === 'innocent'
        ? new Innocent((d.col + 0.5) * TILE, (d.row + 0.5) * TILE, game.floorNum)
        : makeEnemy(d.type, (d.col + 0.5) * TILE, (d.row + 0.5) * TILE, game.floorNum, game.theme);
      this.enemies.push(e);
    }

    for (let i = 0; i < this.hazardDefs.length; i++) {
      const h = this.hazardDefs[i];
      if (h.kind === 'dart') this.hazards.push(new DartTrap(h.col, h.row, h.dir));
      else {
        const C = HAZARD_CLASSES[h.kind];
        if (C) this.hazards.push(new C(h.col, h.row));
      }
    }

    for (let i = 0; i < this.npcDefs.length; i++) {
      const n = this.npcDefs[i];
      this.npcs.push(new NPC(n.x, n.y, n.who));
    }

    if (this.type === ROOM_BOSS) {
      const bosses = makeBoss(this.bossKind, game.floorNum, game.theme);
      for (let i = 0; i < bosses.length; i++) this.enemies.push(bosses[i]);
      game.shake(10);
    }

    for (let i = 0; i < this.itemDefs.length; i++) {
      const d = this.itemDefs[i];
      this.pickups.push(new Pickup(d.x, d.y, 'item', d.item,
        { price: d.price || 0, heartCost: d.heartCost || 0 }));
    }

    if (this.enemies.filter(function (e) { return e.countsForClear; }).length === 0) {
      this.cleared = true;
    }
    this.invalidate();
  }

  /* Blow up a rock (bombs, big explosions). */
  breakRockAt(x, y, radius) {
    let broke = false;
    for (let i = this.rocks.length - 1; i >= 0; i--) {
      const r = this.rocks[i];
      const cx = (r.col + 0.5) * TILE, cy = (r.row + 0.5) * TILE;
      if (dist(cx, cy, x, y) < radius + TILE * 0.4) {
        this.rocks.splice(i, 1);
        broke = true;
        if (r.tinted) {
          /* the blue-veined ones are worth breaking */
          Particles.gibs(cx, cy, 12, '#5d7fc4');
          Particles.ring(cx, cy, 8, 70, '#8fb8ff', 0.5);
          this.pickups.push(new Pickup(cx, cy, 'soul'));
        } else {
          Particles.gibs(cx, cy, 10, '#6a5d55');
          Particles.smoke(cx, cy, 4, '#8a8078');
        }
      }
    }
    if (broke) this.invalidate();
    return broke;
  }

  /* An explosion near a hidden door reveals it. */
  revealSecretFrom(x, y, radius, floor) {
    for (let d = 0; d < 4; d++) {
      if (!this.doorSecret[d]) continue;
      const p = this.doorPoint(d);
      if (dist(p.x, p.y, x, y) > radius + 44) continue;
      this.doorSecret[d] = false;
      const n = floor.at(this.gx + DIRS[d].dx, this.gy + DIRS[d].dy);
      if (n) {
        n.doorSecret[OPPOSITE[d]] = false;
        n.discovered = true;
        n.invalidate();
      }
      this.invalidate();
      Particles.burst(p.x, p.y, 26, '#d8c89a', 240, 6);
      return true;
    }
    return false;
  }

  /* ---- per-frame ------------------------------------------------------ */
  update(dt, game) {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      this.pickups[i].update(dt, this, game);
      if (this.pickups[i].dead) this.pickups.splice(i, 1);
    }
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.update(dt, this, game);
      if (h.dead) { this.hazards.splice(i, 1); this.invalidate(); }
    }
    for (let i = 0; i < this.npcs.length; i++) this.npcs[i].update(dt, this, game);
    if (this.trapdoor) this.trapdoor.update(dt);
    for (let i = 0; i < this.portals.length; i++) this.portals[i].update(dt);
  }

  addDecal(x, y, color, size) {
    if (this.decals.length > 60) this.decals.shift();
    this.decals.push({
      x: x, y: y, r: size || rand(9, 18), color: color,
      a: rand(0.18, 0.34), rot: Math.random() * 6.28
    });
  }

  /* ---- rendering ------------------------------------------------------ */
  /* ---- the room itself -------------------------------------------------
     Floor and walls are expensive to shade properly, and they never change,
     so they are baked once into an offscreen canvas and blitted after that.
     Everything that moves is drawn on top. */
  drawFloorAndWalls(ctx, theme, time) {
    if (!this._bake || this._bakeTheme !== theme.id) this.bakeRoom(theme);
    ctx.drawImage(this._bake, 0, 0);

    /* blood and scorch marks left by the fight */
    ctx.save();
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
      ctx.globalAlpha = d.a;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.r, d.r * 0.68, d.rot, 0, 6.3);
      ctx.fill();
    }
    ctx.restore();

    this.drawLiveDecor(ctx, theme, time);
    this.drawRocks(ctx, theme, time);
    this.drawTorches(ctx, theme, time);
    this.drawDoors(ctx, theme, time);
  }

  bakeRoom(theme) {
    const c = document.createElement('canvas');
    c.width = ROOM_W; c.height = ROOM_H;
    const b = c.getContext('2d');

    /* ---- floor: every tile is a slab standing a few pixels proud of the
       grout, lit from the top left, with its own shadow on the right. ---- */
    for (let row = 1; row < ROOM_ROWS - 1; row++) {
      for (let col = 1; col < ROOM_COLS - 1; col++) {
        this.bakeFloorSlab(b, theme, col, row);
      }
    }

    /* far end of the room sits in deeper shade than the near end */
    const depth = b.createLinearGradient(0, TILE, 0, ROOM_H - TILE);
    depth.addColorStop(0, 'rgba(0,0,0,0.3)');
    depth.addColorStop(0.45, 'rgba(0,0,0,0.05)');
    depth.addColorStop(1, 'rgba(0,0,0,0.16)');
    b.fillStyle = depth;
    b.fillRect(TILE, TILE, ROOM_W - TILE * 2, ROOM_H - TILE * 2);

    /* ---- walls: blocks with a lit face and a capped top ---- */
    for (let row = 0; row < ROOM_ROWS; row++) {
      for (let col = 0; col < ROOM_COLS; col++) {
        if (col !== 0 && row !== 0 && col !== ROOM_COLS - 1 && row !== ROOM_ROWS - 1) continue;
        this.bakeWallBlock(b, theme, col, row);
      }
    }

    /* the walls throw shade across the floor they enclose */
    this.bakeWallShadows(b);

    this._bake = c;
    this._bakeTheme = theme.id;
  }

  bakeFloorSlab(b, theme, col, row) {
    const x = col * TILE, y = row * TILE;
    const n = hash2(this.gx * 31 + col, this.gy * 17 + row);
    const n2 = hash2(this.gx * 97 + col * 3, this.gy * 11 + row * 7);

    /* Big slabs, not a waffle: the joint between stones is a hairline, and
       the tone drifts in patches across the room rather than alternating. */
    const patch = Math.sin((col + this.gx * 2) * 0.7) * Math.cos((row + this.gy) * 0.8);
    const base = mixHex(theme.floorA, theme.floorB, 0.3 + patch * 0.22 + n2 * 0.18);
    const tone = shade(base, -4 + n * 9 + patch * 7);

    b.fillStyle = theme.grout;
    b.fillRect(x, y, TILE, TILE);

    /* the stone's own face, lit from the top left */
    const g = b.createLinearGradient(x, y, x + TILE * 0.8, y + TILE);
    g.addColorStop(0, shade(tone, 11));
    g.addColorStop(0.55, tone);
    g.addColorStop(1, shade(tone, -9));
    b.fillStyle = g;
    b.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);

    /* a hairline bevel: catch along the top and left, shadow down the right */
    b.fillStyle = 'rgba(255,255,255,' + (0.05 + n * 0.05).toFixed(3) + ')';
    b.fillRect(x + 1, y + 1, TILE - 2, 1.5);
    b.fillRect(x + 1, y + 1, 1.5, TILE - 2);
    b.fillStyle = 'rgba(0,0,0,0.22)';
    b.fillRect(x + 1, y + TILE - 2.5, TILE - 2, 1.5);
    b.fillRect(x + TILE - 2.5, y + 1, 1.5, TILE - 2);

    /* wear: grit, a hairline crack, the odd chipped corner */
    if (n > 0.55) {
      b.fillStyle = 'rgba(0,0,0,' + (0.04 + n * 0.05).toFixed(3) + ')';
      b.beginPath();
      b.ellipse(x + 12 + n * 40, y + 16 + n2 * 32, 9 + n * 13, 6 + n2 * 8, n * 3, 0, 6.283);
      b.fill();
    }
    if (n > 0.86) {
      b.fillStyle = theme.speck;
      b.fillRect(x + 10 + n * 30, y + 12 + (1 - n) * 34, 3, 3);
      b.fillRect(x + 22 + n2 * 24, y + 38 - n * 18, 2, 2);
    }
    if (n2 > 0.9) {
      b.strokeStyle = 'rgba(0,0,0,0.3)';
      b.lineWidth = 1.2;
      b.beginPath();
      b.moveTo(x + 4, y + 18 + n * 20);
      b.lineTo(x + 26 + n * 12, y + 30 + n2 * 14);
      b.lineTo(x + TILE - 3, y + 20 + n2 * 24);
      b.stroke();
    }
    if (n > 0.95) {
      b.fillStyle = 'rgba(0,0,0,0.26)';
      b.beginPath();
      b.moveTo(x + TILE - 2, y + 10); b.lineTo(x + TILE - 2, y + 26);
      b.lineTo(x + TILE - 16, y + 16); b.closePath(); b.fill();
    }
    drawThemeDecor(b, theme, x, y, n, 0);
  }

  bakeWallBlock(b, theme, col, row) {
    const x = col * TILE, y = row * TILE;
    const n = hash2(this.gx * 71 + col, this.gy * 53 + row);
    const top = row === 0, bottom = row === ROOM_ROWS - 1;
    const wall = theme.wall;

    /* the cap: the top of the block, seen from above and in shade */
    b.fillStyle = shade(wall, -30);
    b.fillRect(x, y, TILE, TILE);

    /* the face: the side of the block turned towards you. The top wall shows
       a tall one, the side walls a narrow one, the bottom wall none. */
    let fx = x, fy = y, fw = TILE, fh = 0;
    if (top) { fy = y + TILE * 0.5; fh = TILE * 0.5; }
    else if (!bottom) { fy = y + TILE * 0.62; fh = TILE * 0.38; }
    else { fh = 0; }

    if (fh > 0) {
      const g = b.createLinearGradient(fx, fy, fx, fy + fh);
      g.addColorStop(0, shade(wall, 30 + n * 12));
      g.addColorStop(0.6, wall);
      g.addColorStop(1, shade(wall, -22));
      b.fillStyle = g;
      b.fillRect(fx, fy, fw, fh);
      /* the lip where cap meets face catches the light */
      b.fillStyle = rgba(theme.wallTop, 0.75);
      b.fillRect(fx, fy - 2, fw, 3);
    }

    /* masonry: staggered courses, each brick bevelled in its own right */
    const courses = 3;
    const ch = TILE / courses;
    for (let i = 0; i < courses; i++) {
      const by = y + i * ch;
      const offset = ((row * courses + i) % 2) ? TILE / 2 : 0;
      b.fillStyle = theme.wallLine;
      b.fillRect(x, by, TILE, 2);
      for (let k = 0; k < 2; k++) {
        const bx = x + ((offset + k * TILE / 2) % TILE);
        b.fillRect(bx, by, 2, ch);
        b.fillStyle = 'rgba(255,255,255,0.07)';
        b.fillRect(bx + 2, by + 2, TILE / 2 - 4, 1.5);
        b.fillStyle = 'rgba(0,0,0,0.22)';
        b.fillRect(bx + 2, by + ch - 2, TILE / 2 - 4, 1.5);
        b.fillStyle = theme.wallLine;
      }
    }

    /* grime in the corners of each block, and the odd lit stone */
    if (n > 0.8) {
      b.fillStyle = 'rgba(255,255,255,' + ((n - 0.8) * 0.3).toFixed(3) + ')';
      b.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);
    }
    b.strokeStyle = 'rgba(0,0,0,0.4)';
    b.lineWidth = 1;
    b.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
  }

  bakeWallShadows(b) {
    const d = 34;
    let g = b.createLinearGradient(0, TILE, 0, TILE + d);
    g.addColorStop(0, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    b.fillStyle = g; b.fillRect(TILE, TILE, ROOM_W - TILE * 2, d);

    g = b.createLinearGradient(TILE, 0, TILE + d * 0.7, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    b.fillStyle = g; b.fillRect(TILE, TILE, d * 0.7, ROOM_H - TILE * 2);

    g = b.createLinearGradient(ROOM_W - TILE, 0, ROOM_W - TILE - d * 0.7, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    b.fillStyle = g; b.fillRect(ROOM_W - TILE - d * 0.7, TILE, d * 0.7, ROOM_H - TILE * 2);

    g = b.createLinearGradient(0, ROOM_H - TILE, 0, ROOM_H - TILE - d * 0.6);
    g.addColorStop(0, 'rgba(0,0,0,0.34)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    b.fillStyle = g; b.fillRect(TILE, ROOM_H - TILE - d * 0.6, ROOM_W - TILE * 2, d * 0.6);
  }

  /* The few bits of scenery that have to move: molten seams, water sheen. */
  drawLiveDecor(ctx, theme, time) {
    if (theme.decor !== 'lava' && theme.decor !== 'veins' && theme.decor !== 'puddles') return;
    ctx.save();
    for (let row = 1; row < ROOM_ROWS - 1; row += 2) {
      for (let col = 1; col < ROOM_COLS - 1; col += 2) {
        const n = hash2(this.gx * 31 + col, this.gy * 17 + row);
        if (n < 0.72) continue;
        const x = col * TILE + 32, y = row * TILE + 36;
        const pulse = 0.18 + Math.sin(time * 1.8 + n * 9) * 0.12;
        ctx.globalAlpha = Math.max(0, pulse);
        ctx.fillStyle = theme.decor === 'puddles' ? '#9fe4ff'
          : (theme.decor === 'veins' ? '#ff7a92' : '#ff9a3c');
        ctx.beginPath();
        ctx.ellipse(x, y, 16 + n * 10, 8 + n * 5, n * 3, 0, 6.283);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawTorches(ctx, theme, time) {
    for (let i = 0; i < this.torches.length; i++) {
      const t = this.torches[i];
      const flick = 1 + Math.sin(time * 9 + i * 2.1) * 0.12 + Math.sin(time * 23 + i) * 0.06;
      ctx.fillStyle = '#3a3038';
      ctx.fillRect(t.x - 3, t.y - 4, 6, 16);
      const h = 15 * flick;
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = ['#ff6a2a', '#ff9a3c', '#ffd87a'][k];
        const w = 7 - k * 2;
        ctx.beginPath();
        ctx.moveTo(t.x - w, t.y - 2);
        ctx.quadraticCurveTo(t.x + Math.sin(time * 6 + k + i) * 4, t.y - h - k * 2, t.x + w, t.y - 2);
        ctx.closePath(); ctx.fill();
      }
      Renderer.addLight(t.x, t.y - 8, 300 * flick, theme.lightColor, 1);
      Renderer.addGlow(t.x, t.y - 10, 40, '#ffb04a', 0.55);
      if (Math.random() < 0.18) {
        Particles.add({
          x: t.x + rand(-3, 3), y: t.y - 10, vx: rand(-10, 10), vy: rand(-50, -20),
          r: rand(1, 2.4), life: rand(0.4, 0.9), color: '#ffb04a', gravity: -24, glow: true
        });
      }
    }
  }

  drawRocks(ctx, theme, time) {
    for (let i = 0; i < this.rocks.length; i++) {
      const r = this.rocks[i];
      const x = r.col * TILE, y = r.row * TILE;
      const n = hash2(r.col * 13 + this.gx, r.row * 7 + this.gy);
      const base = r.tinted ? '#44588a' : shade(theme.wall, 6);
      const cx = x + TILE / 2;
      const topY = y + 12 + n * 3;          // where the top face sits
      const baseY = y + TILE - 8;           // where it meets the floor
      const w = TILE * 0.38;

      /* shadow, thrown away from the light */
      ctx.fillStyle = 'rgba(0,0,0,0.44)';
      ctx.beginPath();
      ctx.ellipse(cx + 7, baseY + 1, w * 1.06, w * 0.4, 0, 0, 6.283);
      ctx.fill();

      /* the side of the block, in shade */
      const side = ctx.createLinearGradient(cx - w, 0, cx + w, 0);
      side.addColorStop(0, shade(base, -46));
      side.addColorStop(0.45, shade(base, -30));
      side.addColorStop(1, shade(base, -52));
      ctx.fillStyle = side;
      ctx.beginPath();
      ctx.moveTo(cx - w, topY + 4);
      ctx.lineTo(cx - w * 0.92, baseY);
      ctx.quadraticCurveTo(cx, baseY + w * 0.3, cx + w * 0.92, baseY);
      ctx.lineTo(cx + w, topY + 4);
      ctx.closePath();
      ctx.fill();

      /* the top face, catching the light */
      const top = ctx.createLinearGradient(cx - w, topY - 10, cx + w, topY + 12);
      top.addColorStop(0, shade(base, 40));
      top.addColorStop(0.5, shade(base, 12));
      top.addColorStop(1, shade(base, -16));
      ctx.fillStyle = top;
      ctx.beginPath();
      ctx.moveTo(cx - w, topY + 4);
      ctx.lineTo(cx - w * 0.6, topY - 9 - n * 3);
      ctx.lineTo(cx + w * 0.45, topY - 10);
      ctx.lineTo(cx + w, topY + 5);
      ctx.lineTo(cx + w * 0.3, topY + 12);
      ctx.lineTo(cx - w * 0.55, topY + 11);
      ctx.closePath();
      ctx.fill();

      /* the facet edge where top meets side, and a chipped plane */
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - w, topY + 4);
      ctx.lineTo(cx - w * 0.6, topY - 9 - n * 3);
      ctx.lineTo(cx + w * 0.45, topY - 10);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath();
      ctx.moveTo(cx + w * 0.2, baseY - 4);
      ctx.lineTo(cx + w * 0.86, topY + 10);
      ctx.lineTo(cx + w * 0.9, baseY - 2);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - w, topY + 4);
      ctx.lineTo(cx - w * 0.92, baseY);
      ctx.quadraticCurveTo(cx, baseY + w * 0.3, cx + w * 0.92, baseY);
      ctx.lineTo(cx + w, topY + 4);
      ctx.stroke();

      if (r.tinted) {
        const pulse = 0.55 + Math.sin((time || 0) * 2.2 + r.col + r.row) * 0.25;
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.strokeStyle = '#9ec4ff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(cx - 10, baseY - 6);
        ctx.lineTo(cx - 2, topY + 6);
        ctx.lineTo(cx - 8, topY + 1);
        ctx.moveTo(cx - 2, topY + 6);
        ctx.lineTo(cx + 12, topY + 2);
        ctx.stroke();
        ctx.lineWidth = 7;
        ctx.globalAlpha = pulse * 0.4;
        ctx.strokeStyle = 'rgba(120,170,255,0.5)';
        ctx.stroke();
        ctx.restore();
        Renderer.addLight(cx, y + TILE / 2, 86, '#6f9dff', 0.55 * pulse);
        Renderer.addGlow(cx, topY + 4, 26, '#9ec4ff', 0.3 * pulse);
      }
    }
  }

  drawCrackedWall(ctx, theme, d, time) {
    const horizontal = (d === 0 || d === 2);
    const x = horizontal ? DOOR_COL * TILE : (d === 1 ? ROOM_W - TILE : 0);
    const y = horizontal ? (d === 0 ? 0 : ROOM_H - TILE) : DOOR_ROW * TILE;
    const cx = x + TILE / 2, cy = y + TILE / 2;

    ctx.save();
    /* the stone here is a shade off and sunk slightly into the wall */
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x + 5, y + 5, TILE - 10, TILE - 10);

    const seed = this.gx * 13 + this.gy * 7 + d;
    ctx.strokeStyle = 'rgba(14,10,14,0.85)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 6.283 + hash2(seed, i) * 1.2;
      const len = 13 + hash2(seed + 3, i) * 14;
      ctx.lineWidth = 2.6 - i * 0.3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      const mx = cx + Math.cos(a) * len * 0.6 + (hash2(seed, i + 9) - 0.5) * 9;
      const my = cy + Math.sin(a) * len * 0.6 + (hash2(seed, i + 4) - 0.5) * 9;
      ctx.lineTo(mx, my);
      ctx.lineTo(cx + Math.cos(a + 0.3) * len, cy + Math.sin(a + 0.35) * len);
      ctx.stroke();
    }
    /* loose chips of masonry around the fracture */
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    for (let i = 0; i < 4; i++) {
      const a = hash2(seed + 11, i) * 6.283;
      const r = 12 + hash2(seed + 5, i) * 14;
      ctx.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 4, 3);
    }
    /* a thin draught of light leaking through from the other side */
    const leak = 0.1 + Math.sin(time * 1.4 + seed) * 0.05;
    ctx.globalAlpha = Math.max(0, leak);
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34);
    g.addColorStop(0, '#d8c8ff');
    g.addColorStop(1, 'rgba(216,200,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 10, y - 10, TILE + 20, TILE + 20);
    ctx.restore();
  }

  drawDoors(ctx, theme, time) {
    for (let d = 0; d < 4; d++) {
      if (!this.doors[d]) continue;
      if (this.doorSecret[d]) { this.drawCrackedWall(ctx, theme, d, time || 0); continue; }

      const horizontal = (d === 0 || d === 2);
      const w = TILE;
      const x = horizontal ? DOOR_COL * TILE : (d === 1 ? ROOM_W - TILE : 0);
      const y = horizontal ? (d === 0 ? 0 : ROOM_H - TILE) : DOOR_ROW * TILE;

      const to = this.doorTo[d];
      let frame = shade(theme.wall, -26), panel = shade(theme.wall, 24), mark = null;
      if (to === ROOM_BOSS) { frame = '#5e1f26'; panel = '#a8323d'; mark = 'skull'; }
      else if (to === ROOM_TREASURE) { frame = '#6b5a1e'; panel = '#d4b23f'; mark = 'star'; }
      else if (to === ROOM_SHOP) { frame = '#4a5a2a'; panel = '#9cb84a'; mark = 'coin'; }
      else if (to === ROOM_DEVIL) { frame = '#3a0c12'; panel = '#8c1c28'; mark = 'horns'; }
      else if (to === ROOM_ANGEL) { frame = '#6a6450'; panel = '#e8e2c8'; mark = 'halo'; }
      else if (to === ROOM_SECRET) { frame = '#4a4452'; panel = '#8a8498'; mark = null; }

      ctx.fillStyle = frame;
      ctx.fillRect(x, y, w, TILE);

      if (this.doorsOpen) {
        ctx.fillStyle = '#07060a';
        ctx.fillRect(x + 6, y + 6, w - 12, TILE - 12);
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(x + 12, y + 12, w - 24, TILE - 24);
      } else {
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
      }

      /* badge in the middle of the frame */
      const cx = x + w / 2, cy = y + TILE / 2;
      if (mark === 'skull') {
        fillCircle(ctx, cx, cy - 2, 8, '#efe6d6');
        fillCircle(ctx, cx - 3, cy - 3, 2.4, '#2a1016');
        fillCircle(ctx, cx + 3, cy - 3, 2.4, '#2a1016');
        ctx.fillStyle = '#efe6d6'; ctx.fillRect(cx - 5, cy + 4, 10, 4);
      } else if (mark === 'star') {
        star(ctx, cx, cy, 9, 4, 5, 0); ctx.fillStyle = '#ffe79a'; ctx.fill();
      } else if (mark === 'coin') {
        drawCoin(ctx, cx, cy, 8, 0);
      } else if (mark === 'horns') {
        ctx.fillStyle = '#e8d0d0';
        ctx.beginPath();
        ctx.moveTo(cx - 10, cy + 6); ctx.lineTo(cx - 7, cy - 7); ctx.lineTo(cx - 2, cy + 4);
        ctx.lineTo(cx + 2, cy + 4); ctx.lineTo(cx + 7, cy - 7); ctx.lineTo(cx + 10, cy + 6);
        ctx.closePath(); ctx.fill();
        Renderer.addLight(cx, cy, 90, '#ff3a4a', 0.5);
      } else if (mark === 'halo') {
        strokeCircle(ctx, cx, cy, 8, '#fff3c0', 3);
        Renderer.addLight(cx, cy, 110, '#ffe9a0', 0.6);
      }

      ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, TILE - 2);
    }
  }

  drawEntities(ctx, game) {
    for (let i = 0; i < this.hazards.length; i++) this.hazards[i].draw(ctx, game);
    if (this.trapdoor) this.trapdoor.draw(ctx);
    for (let i = 0; i < this.portals.length; i++) this.portals[i].draw(ctx);
    for (let i = 0; i < this.pickups.length; i++) this.pickups[i].draw(ctx, game);
    for (let i = 0; i < this.shells.length; i++) this.shells[i].draw(ctx);
    for (let i = 0; i < this.bombs.length; i++) this.bombs[i].draw(ctx);

    /* actors sorted by depth */
    const actors = this.enemies.slice();
    for (let i = 0; i < this.npcs.length; i++) actors.push(this.npcs[i]);
    actors.push(game.player);
    actors.sort(function (a, b) { return a.y - b.y; });
    for (let i = 0; i < actors.length; i++) {
      if (actors[i] === game.player) {
        if (!game.player.dead) game.player.draw(ctx, game);
      } else actors[i].draw(ctx, game);
    }

    for (let i = 0; i < this.projectiles.length; i++) this.projectiles[i].draw(ctx);
    for (let i = 0; i < this.beams.length; i++) this.beams[i].draw(ctx);
  }
}
