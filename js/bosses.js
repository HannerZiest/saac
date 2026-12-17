/* =========================================================================
   bosses.js -- six bosses, picked by the floor's theme.

   Each one is a state machine of telegraphed attacks and enrages at half
   health. They share BossBase for the health pool, the entrance and the
   enrage bookkeeping.
   ========================================================================= */

class BossBase extends Enemy {
  constructor(x, y, f, opts) {
    super(x, y, opts);
    this.isBoss = true;
    this.floorNum = f;
    this.spawnT = 1.0;
    this.state = 'idle';
    this.timer = 1.2;
    this.rounds = 0;
    this.enraged = false;
    this.knockResist = 0.95;
    this.title = opts.title || opts.name;
    this.subtitle = opts.subtitle || '';
  }

  hurt(damage, dirX, dirY, game) {
    if (this.dead) return;
    this.hp -= damage;
    this.hitFlash = 0.1;
    this.knockX += (dirX || 0) * 22;
    this.knockY += (dirY || 0) * 22;
    if (!this.enraged && this.hp <= this.maxHp * 0.5) {
      this.enraged = true;
      this.onEnrage();
      Particles.ring(this.x, this.y, 20, 180, '#ff6070', 0.6);
      Particles.burst(this.x, this.y, 30, '#ff6070', 260, 7, { glow: true });
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      if (this.onDeath) this.onDeath(game);
    }
  }

  onEnrage() { this.speed *= 1.3; }

  /* Fire `count` projectiles evenly around a circle. */
  ring(game, count, offset, speed, opts) {
    const o = opts || {};
    for (let i = 0; i < count; i++) {
      const a = offset + (i / count) * Math.PI * 2;
      game.room.projectiles.push(new Projectile(
        this.x + Math.cos(a) * this.r * 0.6,
        this.y + Math.sin(a) * this.r * 0.6,
        Math.cos(a) * (speed || 205), Math.sin(a) * (speed || 205),
        { r: o.r || 9, damage: 1, life: o.life || 3.2, color: o.color || '#ff5c6e' }));
    }
  }

  spread(game, count, spreadRad, speed, color) {
    const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
    const base = Math.atan2(n.y, n.x);
    for (let i = 0; i < count; i++) {
      const a = base + (i - (count - 1) / 2) * spreadRad;
      game.room.projectiles.push(new Projectile(this.x, this.y,
        Math.cos(a) * speed, Math.sin(a) * speed,
        { r: 8, damage: 1, life: 3, color: color || '#ff5c6e' }));
    }
  }

  summon(game, type, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28;
      const x = clamp(this.x + Math.cos(a) * rand(50, 100), TILE + 26, ROOM_W - TILE - 26);
      const y = clamp(this.y + Math.sin(a) * rand(50, 100), TILE + 26, ROOM_H - TILE - 26);
      const e = makeEnemy(type, x, y, this.floorNum, game.theme);
      e.spawnT = 0.3;
      game.room.enemies.push(e);
      Particles.burst(x, y, 10, '#7a3a44', 170, 4);
    }
  }
}

/* ================= 1. THE GUTBAG -- a sack of appetite ================= */
class Gutbag extends BossBase {
  constructor(x, y, f) {
    super(x, y, f, {
      r: 46, hp: 100 + (f - 1) * 48, speed: 62 + f * 4, contactDamage: 2,
      color: '#b53a48', name: 'THE GUTBAG', subtitle: 'it has been waiting to be fed'
    });
    this.jiggle = 0;
  }

  chooseAttack() {
    const roll = Math.random();
    if (roll < 0.38) { this.state = 'stomp-approach'; this.timer = 1.4; }
    else if (roll < 0.76) { this.state = 'spray'; this.timer = 0.4; this.rounds = this.enraged ? 4 : 3; }
    else { this.state = 'spawn'; this.timer = 0.5; this.rounds = this.enraged ? 3 : 2; }
  }

  behave(dt, room, game) {
    const p = game.player;
    this.timer -= dt;
    this.jiggle += dt * 4;
    const n = normalizeTo(this.x, this.y, p.x, p.y);

    switch (this.state) {
      case 'idle':
        this.vx = n.x * this.speed * 0.45; this.vy = n.y * this.speed * 0.45;
        if (this.timer <= 0) this.chooseAttack();
        break;
      case 'stomp-approach':
        this.vx = n.x * this.speed * 1.8; this.vy = n.y * this.speed * 1.8;
        if (this.timer <= 0) { this.state = 'stomp-rise'; this.timer = 0.4; }
        break;
      case 'stomp-rise':
        this.vx = this.vy = 0;
        if (this.timer <= 0) {
          this.state = 'stomp-land'; this.timer = 0.35;
          game.shake(15);
          Particles.ring(this.x, this.y, 20, 190, '#ffb08a', 0.45);
          Particles.burst(this.x, this.y + 20, 26, '#7a3a44', 260, 6);
          this.ring(game, this.enraged ? 14 : 10, Math.random() * 3.14);
        }
        break;
      case 'stomp-land':
        this.vx = this.vy = 0;
        if (this.timer <= 0) { this.state = 'idle'; this.timer = rand(0.8, 1.4); }
        break;
      case 'spray':
        this.vx *= 0.8; this.vy *= 0.8;
        if (this.timer <= 0) {
          this.ring(game, this.enraged ? 12 : 9, this.wobble);
          this.rounds--; this.timer = 0.42;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = rand(1, 1.5); }
        }
        break;
      case 'spawn':
        this.vx *= 0.85; this.vy *= 0.85;
        if (this.timer <= 0) {
          this.summon(game, chance(0.6) ? 'fly' : 'leech', 1);
          this.rounds--; this.timer = 0.42;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = rand(0.9, 1.4); }
        }
        break;
    }
  }

  drawBody(ctx, game) {
    const puff = this.state === 'stomp-rise' ? 1.18 : (this.state === 'stomp-land' ? 0.86 : 1);
    const r = this.r * (1 + Math.sin(this.jiggle) * 0.035) * puff;
    const body = this.enraged ? mixHex(this.color, '#ff2a3a', 0.4) : this.color;

    blobPath(ctx, this.x, this.y, r, 18, 0.05, this.jiggle * 0.5);
    const g = ctx.createRadialGradient(this.x - r * .35, this.y - r * .45, r * .1, this.x, this.y, r * 1.15);
    g.addColorStop(0, shade(body, 46)); g.addColorStop(0.55, body); g.addColorStop(1, shade(body, -54));
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 3; ctx.stroke();

    fillCircle(ctx, this.x - r * 0.55, this.y - r * 0.35, r * 0.22, 'rgba(255,255,255,0.08)');
    fillCircle(ctx, this.x + r * 0.5, this.y + r * 0.22, r * 0.17, 'rgba(0,0,0,0.14)');

    const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
    fillCircle(ctx, this.x - r * .34, this.y - r * .22, r * .17, '#f6efe6');
    fillCircle(ctx, this.x + r * .34, this.y - r * .22, r * .17, '#f6efe6');
    fillCircle(ctx, this.x - r * .34 + n.x * 5, this.y - r * .22 + n.y * 5, r * .085, '#1a1018');
    fillCircle(ctx, this.x + r * .34 + n.x * 5, this.y - r * .22 + n.y * 5, r * .085, '#1a1018');

    const open = (this.state === 'spray' || this.state === 'spawn' || this.state === 'stomp-rise') ? 1.6 : 1;
    ctx.fillStyle = '#360a11';
    ctx.beginPath(); ctx.ellipse(this.x, this.y + r * .42, r * .32, r * .2 * open, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#f2e6d8';
    for (let i = -1; i <= 1; i++) {
      ctx.fillRect(this.x + i * r * .18 - r * .045, this.y + r * .42 - r * .2 * open, r * .09, r * .11);
    }
    if (this.enraged) Renderer.addLight(this.x, this.y, 260, '#ff3a4a', 0.5);
  }
}

/* ============ 2. THE HOLLOW MONARCH -- a king of leftovers ============= */
class HollowMonarch extends BossBase {
  constructor(x, y, f) {
    super(x, y, f, {
      r: 40, hp: 115 + (f - 1) * 52, speed: 70, contactDamage: 2,
      color: '#d8d2c0', name: 'THE HOLLOW MONARCH', subtitle: 'the crown outlived the head'
    });
    this.arm = 0;
  }

  chooseAttack() {
    const roll = Math.random();
    if (roll < 0.34) { this.state = 'bonestorm'; this.timer = 0.5; this.rounds = this.enraged ? 5 : 3; }
    else if (roll < 0.68) { this.state = 'blink'; this.timer = 0.45; this.rounds = 3; }
    else { this.state = 'court'; this.timer = 0.6; this.rounds = this.enraged ? 3 : 2; }
  }

  behave(dt, room, game) {
    const p = game.player;
    this.timer -= dt;
    this.arm += dt * 3;
    const n = normalizeTo(this.x, this.y, p.x, p.y);

    switch (this.state) {
      case 'idle':
        this.vx = n.x * this.speed * 0.55; this.vy = n.y * this.speed * 0.55;
        if (this.timer <= 0) this.chooseAttack();
        break;

      case 'bonestorm':
        this.vx *= 0.8; this.vy *= 0.8;
        if (this.timer <= 0) {
          /* a rotating fan of bones */
          const off = this.rounds * 0.5;
          for (let i = 0; i < (this.enraged ? 10 : 8); i++) {
            const a = off + (i / (this.enraged ? 10 : 8)) * 6.28;
            game.room.projectiles.push(new Projectile(this.x, this.y,
              Math.cos(a) * 240, Math.sin(a) * 240,
              { r: 7, damage: 1, life: 3, color: '#efe8d4', fx: { bounce: 1, knock: 1 } }));
          }
          this.rounds--; this.timer = 0.38;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = rand(0.9, 1.3); }
        }
        break;

      case 'blink':
        this.vx = this.vy = 0;
        if (this.timer <= 0) {
          Particles.burst(this.x, this.y, 18, '#b8ffd0', 200, 5, { glow: true });
          for (let t = 0; t < 24; t++) {
            const a = Math.random() * 6.28, d = rand(130, 260);
            const nx = clamp(p.x + Math.cos(a) * d, TILE + 50, ROOM_W - TILE - 50);
            const ny = clamp(p.y + Math.sin(a) * d, TILE + 50, ROOM_H - TILE - 50);
            if (!room.blockedAt(nx, ny, this.r)) { this.x = nx; this.y = ny; break; }
          }
          Particles.burst(this.x, this.y, 18, '#b8ffd0', 200, 5, { glow: true });
          this.spread(game, this.enraged ? 5 : 3, 0.22, 320, '#b8ffd0');
          this.rounds--; this.timer = 0.5;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = rand(0.7, 1.1); }
        }
        break;

      case 'court':
        this.vx *= 0.9; this.vy *= 0.9;
        if (this.timer <= 0) {
          this.summon(game, chance(0.5) ? 'spider' : 'wraith', 1);
          this.rounds--; this.timer = 0.5;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = rand(0.9, 1.4); }
        }
        break;
    }
  }

  drawBody(ctx, game) {
    const r = this.r;
    const float = Math.sin(this.arm * 0.7) * 5;
    const y = this.y + float;

    /* ragged cloak */
    ctx.fillStyle = '#2b2a36';
    ctx.beginPath();
    ctx.moveTo(this.x - r * 0.9, y - r * 0.2);
    ctx.quadraticCurveTo(this.x, y + r * 0.4, this.x + r * 0.9, y - r * 0.2);
    for (let i = 4; i >= 0; i--) {
      ctx.lineTo(this.x - r * 0.9 + (i / 4) * r * 1.8, y + r * 1.1 + (i % 2 ? 10 : 0) + Math.sin(this.arm + i) * 4);
    }
    ctx.closePath(); ctx.fill();

    /* skull */
    fillOrb(ctx, this.x, y - r * 0.25, r * 0.62, this.color, { glossA: 0.12 });
    ctx.fillStyle = '#1b1820';
    ctx.beginPath(); ctx.ellipse(this.x - r * 0.24, y - r * 0.3, r * 0.15, r * 0.19, 0, 0, 6.3); ctx.fill();
    ctx.beginPath(); ctx.ellipse(this.x + r * 0.24, y - r * 0.3, r * 0.15, r * 0.19, 0, 0, 6.3); ctx.fill();
    const glow = this.enraged ? '#ff6a4a' : '#9cffb8';
    fillCircle(ctx, this.x - r * 0.24, y - r * 0.28, r * 0.07, glow);
    fillCircle(ctx, this.x + r * 0.24, y - r * 0.28, r * 0.07, glow);
    Renderer.addGlow(this.x, y - r * 0.28, r * 1.4, glow, 0.5);
    /* teeth */
    ctx.fillStyle = this.color;
    for (let i = -2; i <= 2; i++) ctx.fillRect(this.x + i * r * 0.14 - r * 0.05, y + r * 0.1, r * 0.1, r * 0.16);

    /* crown */
    ctx.fillStyle = '#e0b83c';
    ctx.beginPath();
    ctx.moveTo(this.x - r * 0.5, y - r * 0.62);
    ctx.lineTo(this.x - r * 0.5, y - r * 0.95);
    ctx.lineTo(this.x - r * 0.25, y - r * 0.75);
    ctx.lineTo(this.x, y - r * 1.1);
    ctx.lineTo(this.x + r * 0.25, y - r * 0.75);
    ctx.lineTo(this.x + r * 0.5, y - r * 0.95);
    ctx.lineTo(this.x + r * 0.5, y - r * 0.62);
    ctx.closePath(); ctx.fill();
    Renderer.addLight(this.x, y, 230, glow, 0.5);
  }
}

/* ================ 3. THE WATCHER -- one enormous eye =================== */
class Watcher extends BossBase {
  constructor(x, y, f) {
    super(x, y, f, {
      r: 44, hp: 108 + (f - 1) * 50, speed: 54, contactDamage: 2,
      color: '#e8e4f0', name: 'THE WATCHER', subtitle: 'it has never once blinked'
    });
    this.lid = 0;           // 0 open, 1 closed
    this.pupil = { x: 0, y: 0 };
  }

  chooseAttack() {
    const roll = Math.random();
    if (roll < 0.4) { this.state = 'sweep'; this.timer = 0.2; this.rounds = this.enraged ? 3 : 2; }
    else if (roll < 0.72) { this.state = 'tears'; this.timer = 0.3; this.rounds = this.enraged ? 6 : 4; }
    else { this.state = 'shut'; this.timer = 2.4; this.rounds = 3; }
  }

  behave(dt, room, game) {
    const p = game.player;
    this.timer -= dt;
    const n = normalizeTo(this.x, this.y, p.x, p.y);
    this.pupil.x = lerp(this.pupil.x, n.x, dt * 6);
    this.pupil.y = lerp(this.pupil.y, n.y, dt * 6);

    switch (this.state) {
      case 'idle':
        this.lid = lerp(this.lid, 0, dt * 6);
        this.vx = n.x * this.speed * 0.5; this.vy = n.y * this.speed * 0.5;
        if (this.timer <= 0) this.chooseAttack();
        break;

      case 'sweep':
        this.vx *= 0.9; this.vy *= 0.9;
        if (this.timer <= 0) {
          const a = Math.atan2(n.y, n.x) - 0.7;
          room.beams.push(new Beam(this.x, this.y, a, {
            len: 1000, width: 22, damage: 1, color: '#ff5a6e',
            charge: 0.75, life: 1.1, spin: 1.25
          }));
          this.rounds--; this.timer = 1.9;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = 1.1; }
        }
        break;

      case 'tears':
        this.vx *= 0.92; this.vy *= 0.92;
        if (this.timer <= 0) {
          this.spread(game, this.enraged ? 5 : 3, 0.2, 290, '#cfe8ff');
          this.rounds--; this.timer = 0.28;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = rand(0.8, 1.2); }
        }
        break;

      case 'shut':
        /* armoured while it summons its brood */
        this.lid = lerp(this.lid, 1, dt * 7);
        this.vx = this.vy = 0;
        if (this.rounds > 0 && this.timer < this.rounds * 0.7) {
          this.rounds--;
          this.summon(game, 'orbiter', 1);
        }
        if (this.timer <= 0) { this.state = 'idle'; this.timer = 0.9; }
        break;
    }
  }

  /* While the lid is shut it only takes a sliver of damage. */
  hurt(damage, dx, dy, game) {
    super.hurt(this.lid > 0.6 ? damage * 0.18 : damage, dx, dy, game);
    if (this.lid > 0.6) Particles.sparks(this.x, this.y, 4, '#ffd27a', 140);
  }

  drawBody(ctx, game) {
    const r = this.r;
    /* fleshy socket */
    fillOrb(ctx, this.x, this.y, r * 1.08, '#8a3a46', { gloss: false });
    /* sclera */
    fillOrb(ctx, this.x, this.y, r * 0.92, this.color, { glossA: 0.3 });
    /* iris */
    const px = this.x + this.pupil.x * r * 0.34;
    const py = this.y + this.pupil.y * r * 0.34;
    fillCircle(ctx, px, py, r * 0.36, this.enraged ? '#d02a3a' : '#2f7fd0');
    fillCircle(ctx, px, py, r * 0.17, '#0a0810');
    fillCircle(ctx, px - r * 0.1, py - r * 0.12, r * 0.07, 'rgba(255,255,255,0.9)');
    /* veins */
    ctx.strokeStyle = 'rgba(190,60,70,0.5)'; ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + this.wobble * 0.1;
      ctx.beginPath();
      ctx.moveTo(this.x + Math.cos(a) * r * 0.9, this.y + Math.sin(a) * r * 0.9);
      ctx.quadraticCurveTo(
        this.x + Math.cos(a + 0.3) * r * 0.6, this.y + Math.sin(a + 0.3) * r * 0.6,
        this.x + Math.cos(a) * r * 0.45, this.y + Math.sin(a) * r * 0.45);
      ctx.stroke();
    }
    /* eyelid */
    if (this.lid > 0.02) {
      ctx.fillStyle = '#7a3340';
      ctx.beginPath();
      ctx.ellipse(this.x, this.y - r * (1 - this.lid), r * 1.1, r * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4a1a22'; ctx.lineWidth = 3; ctx.stroke();
    }
    Renderer.addLight(this.x, this.y, 260, this.enraged ? '#ff4a5a' : '#9fd8ff', 0.55);
  }
}

/* ============== 4. SCRAPHOUND -- somebody welded a dog ================ */
class Scraphound extends BossBase {
  constructor(x, y, f) {
    super(x, y, f, {
      r: 38, hp: 112 + (f - 1) * 50, speed: 92, contactDamage: 2,
      color: '#8a8f9c', name: 'SCRAPHOUND', subtitle: 'it still answers to a name nobody remembers'
    });
    this.dirX = 1; this.dirY = 0;
    this.tread = 0;
  }

  chooseAttack() {
    const roll = Math.random();
    if (roll < 0.4) { this.state = 'lockon'; this.timer = 0.6; this.rounds = this.enraged ? 3 : 2; }
    else if (roll < 0.74) { this.state = 'gun'; this.timer = 0.4; this.rounds = this.enraged ? 14 : 9; }
    else { this.state = 'mines'; this.timer = 0.4; this.rounds = 4; }
  }

  behave(dt, room, game) {
    const p = game.player;
    this.timer -= dt;
    this.tread += dt * (1 + Math.hypot(this.vx, this.vy) * 0.01);
    const n = normalizeTo(this.x, this.y, p.x, p.y);

    switch (this.state) {
      case 'idle':
        this.vx = n.x * this.speed * 0.5; this.vy = n.y * this.speed * 0.5;
        if (this.timer <= 0) this.chooseAttack();
        break;

      case 'lockon':
        this.vx *= 0.82; this.vy *= 0.82;
        this.dirX = n.x; this.dirY = n.y;
        if (this.timer <= 0) { this.state = 'pounce'; this.timer = 0.75; Particles.sparks(this.x, this.y, 12, '#ffd27a', 200); }
        break;

      case 'pounce':
        this.vx = this.dirX * 520; this.vy = this.dirY * 520;
        if (this.timer <= 0) {
          this.rounds--;
          if (this.rounds > 0) { this.state = 'lockon'; this.timer = 0.5; }
          else { this.state = 'idle'; this.timer = 0.8; }
        }
        break;

      case 'gun':
        this.vx = -n.x * this.speed * 0.3; this.vy = -n.y * this.speed * 0.3;
        if (this.timer <= 0) {
          const a = Math.atan2(n.y, n.x) + rand(-0.16, 0.16);
          game.room.projectiles.push(new Projectile(this.x + n.x * 24, this.y + n.y * 24,
            Math.cos(a) * 420, Math.sin(a) * 420,
            { r: 6, damage: 1, life: 2, color: '#ffd27a' }));
          Particles.sparks(this.x + n.x * 28, this.y + n.y * 28, 2, '#ffd27a', 120);
          this.rounds--; this.timer = 0.1;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = 1.1; }
        }
        break;

      case 'mines':
        this.vx = -n.y * this.speed; this.vy = n.x * this.speed;
        if (this.timer <= 0) {
          game.room.bombs.push(new Bomb(this.x, this.y, {
            fuse: 2.6, radius: 86, damage: 2, friendly: false
          }));
          this.rounds--; this.timer = 0.45;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = 0.9; }
        }
        break;
    }
  }

  drawBody(ctx, game) {
    const r = this.r;
    const a = Math.atan2(this.dirY, this.dirX);
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(a);

    /* treads */
    ctx.fillStyle = '#2b2832';
    roundRect(ctx, -r * 0.9, -r * 0.95, r * 1.8, r * 0.42, 6); ctx.fill();
    roundRect(ctx, -r * 0.9, r * 0.52, r * 1.8, r * 0.42, 6); ctx.fill();
    ctx.fillStyle = '#4a4654';
    for (let i = 0; i < 6; i++) {
      const o = ((this.tread * 30 + i * 11) % (r * 1.8)) - r * 0.9;
      ctx.fillRect(o, -r * 0.95, 4, r * 0.42);
      ctx.fillRect(o, r * 0.52, 4, r * 0.42);
    }
    /* chassis */
    const g = ctx.createLinearGradient(0, -r * 0.6, 0, r * 0.6);
    g.addColorStop(0, shade(this.color, 40)); g.addColorStop(1, shade(this.color, -42));
    ctx.fillStyle = g;
    roundRect(ctx, -r * 0.8, -r * 0.6, r * 1.7, r * 1.2, 10); ctx.fill();
    ctx.strokeStyle = '#2b2832'; ctx.lineWidth = 2.5; ctx.stroke();
    /* head / muzzle */
    ctx.fillStyle = shade(this.color, -20);
    roundRect(ctx, r * 0.5, -r * 0.34, r * 0.72, r * 0.68, 7); ctx.fill();
    ctx.fillStyle = '#1a1820';
    ctx.fillRect(r * 1.1, -r * 0.12, r * 0.3, r * 0.24);
    /* eye */
    const ec = this.state === 'lockon' || this.state === 'pounce' ? '#ff3a3a' : '#ffd27a';
    fillCircle(ctx, r * 0.72, 0, r * 0.15, ec);
    ctx.restore();

    const ex = this.x + Math.cos(a) * r * 0.72, ey = this.y + Math.sin(a) * r * 0.72;
    Renderer.addGlow(ex, ey, 34, ec, 0.8);
    Renderer.addLight(ex, ey, 230, ec, 0.6);
    if (this.state === 'lockon') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,60,60,0.45)'; ctx.lineWidth = 2; ctx.setLineDash([12, 10]);
      ctx.beginPath(); ctx.moveTo(ex, ey);
      ctx.lineTo(ex + this.dirX * 900, ey + this.dirY * 900); ctx.stroke();
      ctx.restore();
    }
  }
}

/* ============ 5. THE TONGUE -- a maw set into the floor =============== */
class TongueMaw extends BossBase {
  constructor(x, y, f) {
    super(x, y, f, {
      r: 42, hp: 120 + (f - 1) * 55, speed: 58, contactDamage: 2,
      color: '#c04a5a', name: 'THE TONGUE', subtitle: 'it tastes the room before it eats'
    });
    this.lash = 0; this.lashA = 0; this.lashLen = 0;
  }

  chooseAttack() {
    const roll = Math.random();
    if (roll < 0.4) { this.state = 'lash'; this.timer = 0.55; }
    else if (roll < 0.7) { this.state = 'acid'; this.timer = 0.4; this.rounds = this.enraged ? 6 : 4; }
    else { this.state = 'gulp'; this.timer = 0.9; this.rounds = this.enraged ? 12 : 9; }
  }

  behave(dt, room, game) {
    const p = game.player;
    this.timer -= dt;
    const n = normalizeTo(this.x, this.y, p.x, p.y);

    switch (this.state) {
      case 'idle':
        this.vx = n.x * this.speed * 0.5; this.vy = n.y * this.speed * 0.5;
        this.lashLen = lerp(this.lashLen, 0, dt * 8);
        if (this.timer <= 0) this.chooseAttack();
        break;

      case 'lash':
        this.vx *= 0.8; this.vy *= 0.8;
        this.lashA = Math.atan2(n.y, n.x);
        if (this.timer <= 0) {
          this.state = 'lash-out'; this.timer = 0.4;
          room.beams.push(new Beam(this.x, this.y, this.lashA, {
            len: 420, width: 26, damage: 1, color: '#ff8a9c', charge: 0.05, life: 0.3
          }));
          game.shake(8);
        }
        break;

      case 'lash-out':
        this.lashLen = lerp(this.lashLen, 400, dt * 14);
        if (this.timer <= 0) { this.state = 'idle'; this.timer = 0.75; }
        break;

      case 'acid':
        this.vx = -n.y * this.speed * 0.8; this.vy = n.x * this.speed * 0.8;
        if (this.timer <= 0) {
          const tx = clamp(p.x + rand(-70, 70), TILE + 20, ROOM_W - TILE - 20);
          const ty = clamp(p.y + rand(-70, 70), TILE + 20, ROOM_H - TILE - 20);
          room.shells.push(new Shell(this.x, this.y, tx, ty,
            { damage: 1, radius: 58, color: '#9ade3c', flight: 0.9 }));
          room.hazards.push(new SlimePool(tx, ty));
          this.rounds--; this.timer = 0.4;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = 0.9; }
        }
        break;

      case 'gulp':
        this.vx = n.x * this.speed * 1.5; this.vy = n.y * this.speed * 1.5;
        if (this.timer <= 0) {
          this.ring(game, 3, Math.random() * 6.3, 180, { color: '#ff9ab0', r: 7, life: 2.4 });
          this.rounds--; this.timer = 0.18;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = 1.0; }
        }
        break;
    }
  }

  drawBody(ctx, game) {
    const r = this.r;
    const open = (this.state === 'lash-out' || this.state === 'gulp') ? 1.5 : 1;

    /* tongue first, behind the lips */
    if (this.lashLen > 4) {
      ctx.save();
      ctx.translate(this.x, this.y); ctx.rotate(this.lashA);
      const g = ctx.createLinearGradient(0, 0, this.lashLen, 0);
      g.addColorStop(0, '#d8566c'); g.addColorStop(1, '#ff9ab0');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -12); ctx.lineTo(this.lashLen, -7);
      ctx.lineTo(this.lashLen + 14, 0); ctx.lineTo(this.lashLen, 7); ctx.lineTo(0, 12);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    blobPath(ctx, this.x, this.y, r, 16, 0.07, this.wobble * 0.5);
    const g2 = ctx.createRadialGradient(this.x - r * .3, this.y - r * .4, r * .1, this.x, this.y, r * 1.2);
    g2.addColorStop(0, shade(this.color, 40)); g2.addColorStop(1, shade(this.color, -50));
    ctx.fillStyle = g2; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 3; ctx.stroke();

    /* maw */
    ctx.fillStyle = '#3a0c18';
    ctx.beginPath(); ctx.ellipse(this.x, this.y + r * 0.1, r * 0.6, r * 0.34 * open, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#f2e6d8';
    for (let i = -3; i <= 3; i++) {
      const tx = this.x + i * r * 0.16;
      ctx.beginPath();
      ctx.moveTo(tx - r * 0.06, this.y + r * 0.1 - r * 0.34 * open);
      ctx.lineTo(tx, this.y + r * 0.1 - r * 0.1 * open);
      ctx.lineTo(tx + r * 0.06, this.y + r * 0.1 - r * 0.34 * open);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(tx - r * 0.06, this.y + r * 0.1 + r * 0.34 * open);
      ctx.lineTo(tx, this.y + r * 0.1 + r * 0.1 * open);
      ctx.lineTo(tx + r * 0.06, this.y + r * 0.1 + r * 0.34 * open);
      ctx.closePath(); ctx.fill();
    }
    /* little eyes on stalks */
    for (let s = -1; s <= 1; s += 2) {
      const ex = this.x + s * r * 0.55, ey = this.y - r * 0.72 + Math.sin(this.wobble + s) * 3;
      ctx.strokeStyle = shade(this.color, -30); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(this.x + s * r * 0.4, this.y - r * 0.3); ctx.lineTo(ex, ey); ctx.stroke();
      fillOrb(ctx, ex, ey, r * 0.17, '#f6efe6');
      const n = normalizeTo(ex, ey, game.player.x, game.player.y);
      fillCircle(ctx, ex + n.x * 3, ey + n.y * 3, r * 0.08, '#1a1018');
    }
    Renderer.addLight(this.x, this.y, 220, '#ff6a8a', 0.45);
  }
}

/* ============ 6. CARRION TWINS -- two halves of one problem =========== */
class CarrionTwin extends BossBase {
  constructor(x, y, f, side) {
    super(x, y, f, {
      r: 32, hp: 64 + (f - 1) * 28, speed: 104, contactDamage: 2,
      color: side > 0 ? '#c86a3c' : '#6a9cc8',
      name: side > 0 ? 'CARRION TWINS' : 'CARRION TWINS',
      subtitle: 'they were not always two'
    });
    this.side = side;
    this.timer = side > 0 ? 1.0 : 2.2;    // offset so they alternate
  }

  chooseAttack() {
    if (chance(0.55)) { this.state = 'charge-aim'; this.timer = 0.5; }
    else { this.state = 'cross'; this.timer = 0.3; this.rounds = this.enraged ? 4 : 3; }
  }

  behave(dt, room, game) {
    const p = game.player;
    this.timer -= dt;
    const n = normalizeTo(this.x, this.y, p.x, p.y);

    switch (this.state) {
      case 'idle':
        this.vx = (n.x * 0.6 - n.y * this.side * 0.8) * this.speed;
        this.vy = (n.y * 0.6 + n.x * this.side * 0.8) * this.speed;
        if (this.timer <= 0) this.chooseAttack();
        break;
      case 'charge-aim':
        this.vx *= 0.8; this.vy *= 0.8;
        this.dirX = n.x; this.dirY = n.y;
        if (this.timer <= 0) { this.state = 'charge'; this.timer = 0.6; }
        break;
      case 'charge':
        this.vx = this.dirX * 480; this.vy = this.dirY * 480;
        if (this.timer <= 0) { this.state = 'idle'; this.timer = rand(0.8, 1.6); }
        break;
      case 'cross':
        this.vx *= 0.85; this.vy *= 0.85;
        if (this.timer <= 0) {
          const off = this.side > 0 ? 0 : 0.785;
          this.ring(game, 4, off + this.wobble * 0.2, 250,
            { color: this.side > 0 ? '#ffac6a' : '#9fd8ff', r: 8 });
          this.rounds--; this.timer = 0.3;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = rand(0.9, 1.5); }
        }
        break;
    }
  }

  drawBody(ctx, game) {
    const r = this.r;
    blobPath(ctx, this.x, this.y, r, 14, 0.06, this.wobble * 0.6);
    const g = ctx.createRadialGradient(this.x - r * .3, this.y - r * .4, r * .1, this.x, this.y, r * 1.15);
    g.addColorStop(0, shade(this.color, 44)); g.addColorStop(1, shade(this.color, -48));
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 3; ctx.stroke();

    /* stitched seam where they were pulled apart */
    ctx.strokeStyle = '#2a2030'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(this.x, this.y - r); ctx.lineTo(this.x, this.y + r); ctx.stroke();
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(this.x - 6, this.y + i * r * 0.28);
      ctx.lineTo(this.x + 6, this.y + i * r * 0.28 + 4);
      ctx.stroke();
    }
    this.drawEyes(ctx, game.player.x, game.player.y, r, { sx: 0.3, sy: -0.25, er: 0.18 });
    ctx.fillStyle = '#3a0c12';
    ctx.beginPath(); ctx.ellipse(this.x, this.y + r * 0.45, r * 0.3, r * 0.2, 0, 0, 6.3); ctx.fill();
  }
}

/* ---- which boss lives on which floor ---------------------------------- */
const BOSS_BY_THEME = {
  basement: ['gutbag', 'scraphound'],
  caves: ['twins', 'watcher'],
  catacombs: ['monarch', 'watcher'],
  depths: ['scraphound', 'monarch'],
  womb: ['tongue', 'gutbag'],
  hell: ['watcher', 'tongue', 'monarch', 'scraphound']
};

/* Returns an array -- the twins are two bodies. */
function makeBoss(kind, floorNum, theme) {
  const cx = ROOM_W / 2, cy = ROOM_H * 0.38;
  let list;
  switch (kind) {
    case 'monarch': list = [new HollowMonarch(cx, cy, floorNum)]; break;
    case 'watcher': list = [new Watcher(cx, cy, floorNum)]; break;
    case 'scraphound': list = [new Scraphound(cx, cy, floorNum)]; break;
    case 'tongue': list = [new TongueMaw(cx, cy, floorNum)]; break;
    case 'twins': list = [
      new CarrionTwin(cx - 110, cy, floorNum, 1),
      new CarrionTwin(cx + 110, cy, floorNum, -1)
    ]; break;
    default: list = [new Gutbag(cx, cy, floorNum)];
  }
  if (theme) {
    list.forEach(function (b) {
      b.maxHp = Math.round(b.maxHp * (0.9 + theme.hpMul * 0.25));
      b.hp = b.maxHp;
      b.applyTheme(theme);
      b.name = b.title;      // bosses keep their own name, no theme prefix
    });
  }
  return list;
}

function pickBossKind(theme) {
  const list = BOSS_BY_THEME[theme.id] || ['gutbag'];
  return choice(list);
}
