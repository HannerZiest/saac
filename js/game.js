/* =========================================================================
   game.js -- game states, the main loop, and all combat resolution.

   States: title -> playing (<-> paused) -> gameover | win
   The win state is per floor: you can descend into a harder floor with the
   stats and items you have collected, or start a fresh run.
   ========================================================================= */

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.state = 'title';
    this.time = 0;

    this.floorNum = 1;
    this.floor = null;
    this.room = null;
    this.player = null;

    this.transitionT = 0;
    this.shakeT = 0;
    this.shakeMag = 0;
    this.toast = null;
    this.bossIntro = 0;
    this.bossDeathT = 0;
    this.roomClearT = 0;
    this.bossReward = null;
    this.stats = { kills: 0, rooms: 0 };

    this.lastTime = 0;
    this.loop = this.loop.bind(this);
  }

  /* ---- run lifecycle --------------------------------------------------- */
  startRun() {
    this.player = new Player();
    this.floorNum = 1;
    this.stats = { kills: 0, rooms: 0 };
    this.bossReward = null;
    this.buildFloor();
    this.state = 'playing';
  }

  nextFloor() {
    this.floorNum++;
    this.player.heal(2);
    this.player.invuln = 1.0;
    this.bossReward = null;
    this.buildFloor();
    this.state = 'playing';
  }

  buildFloor() {
    this.floor = generateFloor(this.floorNum);
    this.room = this.floor.start;
    this.room.visited = true;
    this.room.spawnContents(this);
    this.player.x = ROOM_W / 2;
    this.player.y = ROOM_H / 2;
    this.player.vx = this.player.vy = 0;
    this.player.dead = false;
    Particles.clear();
    this.toast = null;
    this.transitionT = 0.35;
    this.bossIntro = 0;
    this.bossDeathT = 0;
    this.roomClearT = 0;
  }

  showToast(name, desc) {
    this.toast = { name: name, desc: desc, t: 0, life: 3.0 };
  }

  shake(mag) {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeT = Math.max(this.shakeT, 0.28);
  }

  /* ---- room transitions ------------------------------------------------ */
  changeRoom(dir) {
    const next = this.floor.at(this.room.gx + DIRS[dir].dx, this.room.gy + DIRS[dir].dy);
    if (!next) return;

    this.room.projectiles.length = 0;
    Particles.clear();

    this.room = next;
    const firstVisit = !next.visited;
    next.visited = true;

    if (next.type === ROOM_TREASURE && !next.spawned) {
      next.itemDef = pickItem(this.player.items);
    }
    next.spawnContents(this);

    const entry = next.entryPoint(OPPOSITE[dir], this.player.r);
    this.player.x = entry.x;
    this.player.y = entry.y;
    this.player.vx = this.player.vy = 0;
    this.player.invuln = Math.max(this.player.invuln, 0.6);

    this.transitionT = 0.26;
    if (next.type === ROOM_BOSS && firstVisit) this.bossIntro = 2.2;
  }

  /* ---- input for the non-gameplay states -------------------------------- */
  handleMetaInput() {
    if (this.state === 'title') {
      if (Input.pressedAny(['Enter', 'Space'])) this.startRun();
      return;
    }
    if (this.state === 'gameover') {
      if (Input.pressedAny(['KeyR', 'Enter'])) this.startRun();
      else if (Input.pressed('Escape')) this.state = 'title';
      return;
    }
    if (this.state === 'win') {
      if (Input.pressed('Enter')) this.nextFloor();
      else if (Input.pressed('KeyR')) this.startRun();
      else if (Input.pressed('Escape')) this.state = 'title';
      return;
    }
    if (this.state === 'paused') {
      if (Input.pressedAny(['KeyP', 'Escape'])) this.state = 'playing';
      else if (Input.pressed('KeyR')) this.startRun();
      return;
    }
    /* playing */
    if (Input.pressedAny(['KeyP', 'Escape'])) this.state = 'paused';
    else if (Input.pressed('KeyR')) this.startRun();
  }

  /* ---- update ----------------------------------------------------------- */
  update(dt) {
    this.time += dt;
    this.handleMetaInput();

    if (this.shakeT > 0) {
      this.shakeT -= dt;
      if (this.shakeT <= 0) this.shakeMag = 0;
    }
    if (this.toast) {
      this.toast.t += dt;
      this.toast.life -= dt;
      if (this.toast.life <= 0) this.toast = null;
    }

    if (this.state !== 'playing') {
      Particles.update(dt);
      return;
    }

    if (this.bossIntro > 0) this.bossIntro -= dt;
    if (this.roomClearT > 0) this.roomClearT -= dt;

    /* Freeze the world for the room-entry fade. */
    if (this.transitionT > 0) {
      this.transitionT -= dt;
      Particles.update(dt);
      return;
    }

    /* Boss death celebration before the win screen. */
    if (this.bossDeathT > 0) {
      this.bossDeathT -= dt;
      Particles.update(dt);
      if (Math.random() < 0.4) {
        Particles.burst(rand(ROOM_W * 0.3, ROOM_W * 0.7), rand(ROOM_H * 0.2, ROOM_H * 0.6),
          6, '#e8505f', 220, 6);
      }
      if (this.bossDeathT <= 0) this.winFloor();
      return;
    }

    const room = this.room;
    const p = this.player;

    p.update(dt, room, this);
    room.update(dt, this);

    /* --- enemies --- */
    for (let i = 0; i < room.enemies.length; i++) {
      room.enemies[i].update(dt, room, this);
    }
    this.separateEnemies(room.enemies);

    /* --- projectiles --- */
    for (let i = room.projectiles.length - 1; i >= 0; i--) {
      const pr = room.projectiles[i];
      pr.update(dt, room);

      if (!pr.dead) {
        if (pr.friendly) {
          for (let j = 0; j < room.enemies.length; j++) {
            const e = room.enemies[j];
            if (e.spawnT > 0) continue;             // still rising out of the floor
            if (circlesOverlap(pr, e)) {
              const n = normalizeTo(0, 0, pr.vx, pr.vy);
              e.hurt(pr.damage, n.x, n.y);
              Particles.splash(pr.x, pr.y, '#bfefff');
              pr.dead = true;
              break;
            }
          }
        } else if (p.invuln <= 0 && circlesOverlap(pr, p)) {
          if (p.takeDamage(pr.damage, pr.x, pr.y)) this.shake(8);
          Particles.splash(pr.x, pr.y, pr.color);
          pr.dead = true;
        }
      }

      if (pr.dead) {
        if (pr.friendly) Particles.splash(pr.x, pr.y, '#9fe4ff');
        room.projectiles.splice(i, 1);
      }
    }

    /* --- contact damage --- */
    for (let i = 0; i < room.enemies.length; i++) {
      const e = room.enemies[i];
      if (e.spawnT > 0) continue;
      if (circlesOverlap(e, p)) {
        if (p.takeDamage(e.contactDamage, e.x, e.y)) this.shake(8);
      }
    }

    /* --- enemy deaths --- */
    for (let i = room.enemies.length - 1; i >= 0; i--) {
      const e = room.enemies[i];
      if (!e.dead) continue;
      room.enemies.splice(i, 1);
      this.stats.kills++;
      Particles.burst(e.x, e.y, e.isBoss ? 40 : 14, e.color, e.isBoss ? 300 : 190, e.isBoss ? 8 : 5);

      if (e.isBoss) {
        this.shake(18);
        this.bossDeathT = 1.5;
        room.projectiles.length = 0;
        return;    // stop here; the celebration takes over next frame
      }

      if (chance(0.05)) room.pickups.push(new Pickup(e.x, e.y, 'full'));
      else if (chance(0.13)) room.pickups.push(new Pickup(e.x, e.y, 'half'));
    }

    /* --- pickups --- */
    for (let i = room.pickups.length - 1; i >= 0; i--) {
      const pk = room.pickups[i];
      if (pk.spawnT > 0.25 && circlesOverlap(pk, p)) pk.collect(p, this);
      if (pk.dead) room.pickups.splice(i, 1);
    }

    /* --- clearing the room opens the doors --- */
    if (!room.cleared && room.enemies.length === 0) {
      room.cleared = true;
      this.stats.rooms++;
      this.roomClearT = 0.8;
      room.projectiles.length = 0;
    }

    /* --- death --- */
    if (p.dead) {
      Particles.burst(p.x, p.y, 22, '#e8404a', 200, 6);
      this.shake(14);
      this.state = 'gameover';
      return;
    }

    /* --- walking through a door --- */
    if (room.cleared) {
      const th = TILE * 0.5;
      let dir = -1;
      if (p.y < th) dir = 0;
      else if (p.x > ROOM_W - th) dir = 1;
      else if (p.y > ROOM_H - th) dir = 2;
      else if (p.x < th) dir = 3;
      if (dir >= 0 && room.doors[dir]) this.changeRoom(dir);
    }

    Particles.update(dt);
  }

  /* The boss is dead: hand out a reward and show the floor-clear screen. */
  winFloor() {
    const item = pickItem(this.player.items);
    this.player.addItem(item);
    this.bossReward = item;
    this.player.heal(4);
    if (this.room && !this.room.cleared && this.room.enemies.length === 0) {
      this.room.cleared = true;
      this.stats.rooms++;
    }
    this.state = 'win';
  }

  /* Keep enemies from piling into a single point. */
  separateEnemies(list) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.isBoss || b.isBoss) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const rr = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.0001 && d2 < rr * rr) {
          const d = Math.sqrt(d2);
          const push = (rr - d) * 0.5;
          const nx = dx / d, ny = dy / d;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
        }
      }
    }
  }

  /* ---- draw ------------------------------------------------------------- */
  draw() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#08070a';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    if (this.state === 'title') {
      UI.drawTitle(ctx, this);
      return;
    }

    ctx.save();
    if (this.shakeT > 0) {
      const m = this.shakeMag * (this.shakeT / 0.28);
      ctx.translate(rand(-m, m), rand(-m, m));
    }

    /* --- room --- */
    ctx.save();
    ctx.translate(0, HUD_H);
    ctx.beginPath();
    ctx.rect(0, 0, ROOM_W, ROOM_H);
    ctx.clip();

    this.room.drawFloorAndWalls(ctx);
    this.room.drawEntities(ctx, this);
    if (!this.player.dead) this.player.draw(ctx);
    Particles.draw(ctx);

    /* flash when the room clears */
    if (this.roomClearT > 0) {
      ctx.fillStyle = 'rgba(255,240,200,' + (this.roomClearT / 0.8 * 0.16).toFixed(3) + ')';
      ctx.fillRect(0, 0, ROOM_W, ROOM_H);
    }

    /* fade in on room entry */
    if (this.transitionT > 0) {
      ctx.fillStyle = 'rgba(6,5,8,' + clamp(this.transitionT / 0.26, 0, 1).toFixed(3) + ')';
      ctx.fillRect(0, 0, ROOM_W, ROOM_H);
    }
    ctx.restore();

    /* --- overlays --- */
    UI.drawHUD(ctx, this);
    UI.drawMinimap(ctx, this);

    const boss = this.room.enemies.find(function (e) { return e.isBoss; });
    if (boss && boss.spawnT <= 0) UI.drawBossBar(ctx, boss);

    if (this.bossIntro > 0) {
      const a = clamp(this.bossIntro / 0.6, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      drawText(ctx, 'THE GUTBAG', CANVAS_W / 2, HUD_H + 120, {
        font: 'bold 46px "Courier New", monospace', color: '#e8404a', align: 'center'
      });
      ctx.restore();
    }

    if (this.toast) UI.drawToast(ctx, this.toast);

    if (this.state === 'paused') UI.drawPause(ctx, this);
    else if (this.state === 'gameover') UI.drawGameOver(ctx, this);
    else if (this.state === 'win') {
      UI.drawWin(ctx, this);
      if (this.bossReward) {
        drawText(ctx, 'REWARD: ' + this.bossReward.name + ' (' + this.bossReward.desc + ')',
          CANVAS_W / 2, 340, { font: '16px "Courier New", monospace', color: '#f0c53c', align: 'center' });
      }
    }

    ctx.restore();
  }

  /* ---- main loop --------------------------------------------------------- */
  loop(ts) {
    if (!this.lastTime) this.lastTime = ts;
    /* clamp dt so an alt-tabbed tab doesn't teleport anyone through a wall */
    const dt = Math.min(0.05, (ts - this.lastTime) / 1000) || 0;
    this.lastTime = ts;

    this.update(dt);
    this.draw();
    Input.endFrame();

    requestAnimationFrame(this.loop);
  }

  start() {
    requestAnimationFrame(this.loop);
  }
}

/* ---- bootstrap ---------------------------------------------------------- */
(function () {
  const canvas = document.getElementById('game');
  Input.init();
  const game = new Game(canvas);
  window.GAME = game;   // handy for poking at things from the console
  game.start();
})();
