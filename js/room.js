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
        Particles.gibs(cx, cy, 10, '#6a5d55');
        Particles.smoke(cx, cy, 4, '#8a8078');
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
  drawFloorAndWalls(ctx, theme, time) {
    for (let row = 0; row < ROOM_ROWS; row++) {
      for (let col = 0; col < ROOM_COLS; col++) {
        const x = col * TILE, y = row * TILE;
        const isWall = (col === 0 || row === 0 || col === ROOM_COLS - 1 || row === ROOM_ROWS - 1);
        const n = hash2(this.gx * 31 + col, this.gy * 17 + row);

        if (isWall) {
          ctx.fillStyle = theme.wall;
          ctx.fillRect(x, y, TILE, TILE);
          ctx.fillStyle = 'rgba(255,255,255,' + (0.02 + n * 0.055).toFixed(3) + ')';
          ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
          ctx.fillStyle = theme.wallLine;
          ctx.fillRect(x, y + TILE / 2 - 1, TILE, 3);
          const off = ((row + col) % 2) ? TILE / 2 : 0;
          ctx.fillRect(x + off, y, 3, TILE / 2);
          ctx.fillRect(x + ((off + TILE / 2) % TILE), y + TILE / 2, 3, TILE / 2);
          ctx.fillStyle = rgba(theme.wallTop, 0.5);
          ctx.fillRect(x, y, TILE, 3);
          ctx.strokeStyle = 'rgba(0,0,0,0.38)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
        } else {
          ctx.fillStyle = ((col + row) % 2 === 0) ? theme.floorA : theme.floorB;
          ctx.fillRect(x, y, TILE, TILE);
          ctx.fillStyle = theme.grout;
          ctx.fillRect(x, y, TILE, 1.5);
          ctx.fillRect(x, y, 1.5, TILE);
          if (n > 0.86) {
            ctx.fillStyle = theme.speck;
            ctx.fillRect(x + 10 + n * 30, y + 12 + (1 - n) * 34, 4, 4);
          }
          drawThemeDecor(ctx, theme, x, y, n, time);
        }
      }
    }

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

    /* inner shadow under the top wall */
    const g = ctx.createLinearGradient(0, TILE, 0, TILE + 30);
    g.addColorStop(0, 'rgba(0,0,0,0.42)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(TILE, TILE, ROOM_W - TILE * 2, 30);

    this.drawRocks(ctx, theme);
    this.drawTorches(ctx, theme, time);
    this.drawDoors(ctx, theme);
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

  drawRocks(ctx, theme) {
    for (let i = 0; i < this.rocks.length; i++) {
      const r = this.rocks[i];
      const x = r.col * TILE, y = r.row * TILE;
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(x + 7, y + 14, TILE - 14, TILE - 16);
      const g = ctx.createLinearGradient(x, y, x + TILE, y + TILE);
      g.addColorStop(0, shade(theme.wall, 26));
      g.addColorStop(1, shade(theme.wall, -30));
      ctx.fillStyle = g;
      roundRect(ctx, x + 5, y + 5, TILE - 10, TILE - 12, 9); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      roundRect(ctx, x + 11, y + 10, TILE - 28, TILE - 32, 6); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2;
      roundRect(ctx, x + 5, y + 5, TILE - 10, TILE - 12, 9); ctx.stroke();
    }
  }

  drawDoors(ctx, theme) {
    for (let d = 0; d < 4; d++) {
      if (!this.doors[d]) continue;
      if (this.doorSecret[d]) continue;          // still looks like wall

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
