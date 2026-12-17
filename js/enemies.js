/* =========================================================================
   enemies.js -- the bestiary.

   Every enemy derives from Enemy, which owns the shared physics, status
   effects (poison, freeze, knockback) and the shadow/flash rendering.
   Subclasses only implement `behave()` and `drawBody()`.

   Floor themes tint every enemy and prefix its name, so a Gaper in the
   Hellgate is an Infernal Gaper, redder, faster and tougher.
   ========================================================================= */

/* Set by the game each frame: the player's slowing aura, if any. */
let GLOBAL_ENEMY_SLOW = 1;

class Enemy {
  constructor(x, y, opts) {
    const o = opts || {};
    this.x = x; this.y = y;
    this.r = o.r || 16;
    this.maxHp = o.hp || 6;
    this.hp = this.maxHp;
    this.speed = o.speed || 70;
    this.contactDamage = o.contactDamage === undefined ? 1 : o.contactDamage;
    this.name = o.name || 'thing';
    this.baseColor = o.color || '#d0455a';
    this.color = this.baseColor;
    this.countsForClear = o.countsForClear !== false;
    this.knockResist = o.knockResist || 0;

    this.dead = false;
    this.vx = 0; this.vy = 0;
    this.knockX = 0; this.knockY = 0;
    this.hitFlash = 0;
    this.wobble = Math.random() * Math.PI * 2;
    this.spawnT = o.spawnT === undefined ? 0.35 : o.spawnT;
    this.poisonT = 0; this.poisonTick = 0; this.poisonDmg = 0;
    this.frozenT = 0;
    this.z = 0;                 // height off the ground, for hoppers
    this.spectral = !!o.spectral;
  }

  /* Enemies carry their floor's colour and name. */
  applyTheme(theme) {
    if (!theme) return this;
    this.color = themeTint(theme, this.baseColor);
    this.name = theme.prefix + this.name;
    return this;
  }

  speedMul() {
    return (this.frozenT > 0 ? 0.42 : 1) * GLOBAL_ENEMY_SLOW;
  }

  hurt(damage, dirX, dirY, game) {
    if (this.dead) return;
    this.hp -= damage;
    this.hitFlash = 0.12;
    const k = 210 * (1 - this.knockResist);
    this.knockX += (dirX || 0) * k;
    this.knockY += (dirY || 0) * k;
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      if (this.onDeath && game) this.onDeath(game);
    }
  }

  poison(seconds, dps) {
    this.poisonT = Math.max(this.poisonT, seconds);
    this.poisonDmg = Math.max(this.poisonDmg, dps);
  }

  freeze(seconds) { this.frozenT = Math.max(this.frozenT, seconds); }

  move(dt, room) {
    this.x += (this.vx * this.speedMul() + this.knockX) * dt;
    this.y += (this.vy * this.speedMul() + this.knockY) * dt;

    const decay = Math.max(0, 1 - 9 * dt);
    this.knockX *= decay; this.knockY *= decay;

    const normals = [];
    if (!this.spectral) {
      /* anything on the ground has to walk around pits */
      const solids = (this.flying || this.z > 10) ? room.getSolids() : room.getBlockers();
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < solids.length; i++) {
          const n = resolveCircleRect(this, solids[i]);
          if (n && pass === 0) normals.push(n);
        }
      }
    }
    this.x = clamp(this.x, TILE * 0.5, ROOM_W - TILE * 0.5);
    this.y = clamp(this.y, TILE * 0.5, ROOM_H - TILE * 0.5);
    return normals;
  }

  update(dt, room, game) {
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.frozenT > 0) this.frozenT -= dt;
    this.wobble += dt * 6 * this.speedMul();

    if (this.poisonT > 0) {
      this.poisonT -= dt;
      this.poisonTick -= dt;
      if (this.poisonTick <= 0) {
        this.poisonTick = 0.42;
        this.hurt(this.poisonDmg, 0, 0, game);
        Particles.add({
          x: this.x + rand(-6, 6), y: this.y - 4, vx: rand(-14, 14), vy: -34,
          r: rand(1.6, 3.2), life: 0.5, color: '#9ade3c', gravity: -20, glow: true
        });
      }
    }

    if (this.spawnT > 0) {
      this.spawnT -= dt;
      this.vx = this.vy = 0;
      this.move(dt, room);
      return;
    }
    this.behave(dt, room, game);
    this.move(dt, room);
  }

  behave() { }

  /* ---- shared rendering ---------------------------------------------- */
  drawEyes(ctx, px, py, size, opts) {
    const o = opts || {};
    const n = normalizeTo(this.x, this.y, px, py);
    const sx = o.sx || 0.32, sy = o.sy || -0.1;
    const er = size * (o.er || 0.2);
    const col = o.white || '#fff';
    fillCircle(ctx, this.x - size * sx + n.x * 2, this.y + size * sy + n.y * 2, er, col);
    fillCircle(ctx, this.x + size * sx + n.x * 2, this.y + size * sy + n.y * 2, er, col);
    fillCircle(ctx, this.x - size * sx + n.x * 4.5, this.y + size * sy + n.y * 4.5, er * 0.5, '#15101c');
    fillCircle(ctx, this.x + size * sx + n.x * 4.5, this.y + size * sy + n.y * 4.5, er * 0.5, '#15101c');
  }

  draw(ctx, game) {
    const scale = this.spawnT > 0 ? clamp(1 - this.spawnT / 0.35, 0.12, 1) : 1;
    ctx.save();

    dropShadow(ctx, this.x, this.y + this.r * 0.85 + this.z * 0.2,
      this.r * 0.82 * (1 - this.z * 0.002), this.r * 0.34, 0.32 - this.z * 0.0009);

    if (scale < 1) {
      ctx.translate(this.x, this.y);
      ctx.scale(scale, scale);
      ctx.translate(-this.x, -this.y);
      ctx.globalAlpha = scale;
    }
    if (this.spectral) ctx.globalAlpha *= 0.72;

    this.drawBody(ctx, game);

    if (this.frozenT > 0) {
      ctx.globalAlpha *= 0.55;
      fillCircle(ctx, this.x, this.y - this.z, this.r + 2, 'rgba(150,220,255,0.6)');
      ctx.globalAlpha /= 0.55;
      strokeCircle(ctx, this.x, this.y - this.z, this.r + 2, 'rgba(220,245,255,0.8)', 1.6);
    }
    if (this.poisonT > 0) {
      ctx.globalAlpha *= 0.4;
      fillCircle(ctx, this.x, this.y - this.z, this.r * 0.95, '#6aa82a');
      ctx.globalAlpha /= 0.4;
    }
    if (this.hitFlash > 0) {
      ctx.globalAlpha = 0.8;
      fillCircle(ctx, this.x, this.y - this.z, this.r, '#ffffff');
    }
    ctx.restore();
  }

  drawBody(ctx, game) {
    fillOrb(ctx, this.x, this.y - this.z, this.r, this.color);
    this.drawEyes(ctx, game.player.x, game.player.y, this.r);
  }
}

/* ========================= the roster ================================== */

/* 1. Gaper -- walks at you, forever. */
class Gaper extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 17, hp: 7 + f * 2.2, speed: 76 + f * 5, color: '#e05c62', name: 'Gaper' });
  }
  behave(dt, room, game) {
    const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
    const wob = Math.sin(this.wobble * 0.5) * 0.25;
    this.vx = (n.x - n.y * wob) * this.speed;
    this.vy = (n.y + n.x * wob) * this.speed;
  }
  drawBody(ctx, game) {
    const r = this.r + Math.sin(this.wobble) * 0.8;
    fillOrb(ctx, this.x, this.y, r, this.color);
    this.drawEyes(ctx, game.player.x, game.player.y, this.r);
    ctx.fillStyle = '#3a0c12';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + r * 0.44, r * 0.34, r * 0.28 + Math.sin(this.wobble * 2) * 2, 0, 0, 6.3);
    ctx.fill();
  }
}

/* 2. Fly -- drifts at random, bounces off everything. */
class Fly extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 11, hp: 4 + f * 1.4, speed: 130 + f * 7, color: '#3d3a46', name: 'Fly' });
    this.flying = true;
    const a = Math.random() * 6.28;
    this.vx = Math.cos(a) * this.speed; this.vy = Math.sin(a) * this.speed;
    this.turnIn = rand(0.5, 1.2);
  }
  behave(dt, room, game) {
    this.turnIn -= dt;
    if (this.turnIn <= 0) {
      this.turnIn = rand(0.5, 1.3);
      const a = Math.random() * 6.28;
      const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
      let vx = Math.cos(a) * 0.65 + n.x * 0.35;
      let vy = Math.sin(a) * 0.65 + n.y * 0.35;
      const len = Math.hypot(vx, vy) || 1;
      this.vx = vx / len * this.speed; this.vy = vy / len * this.speed;
    }
  }
  move(dt, room) {
    const normals = super.move(dt, room);
    for (let i = 0; i < normals.length; i++) {
      const n = normals[i];
      const dot = this.vx * n.x + this.vy * n.y;
      if (dot < 0) { this.vx -= 2 * dot * n.x; this.vy -= 2 * dot * n.y; }
    }
    return normals;
  }
  drawBody(ctx) {
    const w = Math.sin(this.wobble * 4) * 5;
    ctx.fillStyle = 'rgba(220,225,240,0.5)';
    ctx.beginPath(); ctx.ellipse(this.x - 10, this.y - 4 + w * 0.3, 8, 4.5, -0.5, 0, 6.3); ctx.fill();
    ctx.beginPath(); ctx.ellipse(this.x + 10, this.y - 4 - w * 0.3, 8, 4.5, 0.5, 0, 6.3); ctx.fill();
    fillOrb(ctx, this.x, this.y, this.r, this.color);
    fillCircle(ctx, this.x - 3.6, this.y - 2, 3, '#e8e3ee');
    fillCircle(ctx, this.x + 3.6, this.y - 2, 3, '#e8e3ee');
    fillCircle(ctx, this.x - 3.6, this.y - 2, 1.5, '#12101a');
    fillCircle(ctx, this.x + 3.6, this.y - 2, 1.5, '#12101a');
  }
}

/* 3. Spitter -- holds range, puffs up, spits. */
class Spitter extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 18, hp: 9 + f * 2.8, speed: 52, color: '#6fae4e', name: 'Spitter' });
    this.cd = rand(0.9, 1.9); this.telegraph = 0; this.preferred = 240;
  }
  behave(dt, room, game) {
    const p = game.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const n = normalizeTo(this.x, this.y, p.x, p.y);
    if (this.telegraph > 0) {
      this.telegraph -= dt; this.vx = this.vy = 0;
      if (this.telegraph <= 0) {
        const sp = 250;
        room.projectiles.push(new Projectile(this.x, this.y, n.x * sp, n.y * sp,
          { r: 8, damage: 1, life: 2.6, color: '#a8e05a' }));
        Particles.splash(this.x + n.x * 12, this.y + n.y * 12, '#a8e05a');
      }
      return;
    }
    let move = 0;
    if (d > this.preferred + 40) move = 1; else if (d < this.preferred - 60) move = -1;
    const strafe = Math.sin(this.wobble * 0.35) * 0.55;
    this.vx = (n.x * move - n.y * strafe) * this.speed;
    this.vy = (n.y * move + n.x * strafe) * this.speed;
    this.cd -= dt;
    if (this.cd <= 0) { this.cd = rand(1.7, 2.5); this.telegraph = 0.42; }
  }
  drawBody(ctx, game) {
    const puff = this.telegraph > 0 ? 1 + (0.42 - this.telegraph) * 0.9 : 1;
    const r = this.r * puff;
    fillOrb(ctx, this.x, this.y, r, this.color);
    fillCircle(ctx, this.x - r * 0.5, this.y + r * 0.4, r * 0.16, shade(this.color, -34));
    fillCircle(ctx, this.x + r * 0.55, this.y + r * 0.18, r * 0.13, shade(this.color, -34));
    this.drawEyes(ctx, game.player.x, game.player.y, this.r);
    ctx.fillStyle = this.telegraph > 0 ? '#d8ff8a' : '#2c4418';
    ctx.beginPath(); ctx.ellipse(this.x, this.y + r * 0.45, r * 0.3, r * 0.2, 0, 0, 6.3); ctx.fill();
    if (this.telegraph > 0) Renderer.addLight(this.x, this.y, 90, '#a8e05a', 0.5);
  }
}

/* 4. Charger -- winds up, then dashes until it hits something. */
class Charger extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 19, hp: 11 + f * 3, speed: 60, contactDamage: 2, color: '#9a5ad0', name: 'Charger' });
    this.state = 'idle'; this.timer = rand(0.4, 1.1); this.dirX = 0; this.dirY = 0;
  }
  behave(dt, room, game) {
    const p = game.player;
    this.timer -= dt;
    if (this.state === 'idle') {
      const n = normalizeTo(this.x, this.y, p.x, p.y);
      this.vx = n.x * this.speed; this.vy = n.y * this.speed;
      if (this.timer <= 0) { this.state = 'windup'; this.timer = 0.55; }
    } else if (this.state === 'windup') {
      this.vx = this.vy = 0;
      const n = normalizeTo(this.x, this.y, p.x, p.y);
      if (this.timer > 0.12) { this.dirX = n.x; this.dirY = n.y; }
      if (this.timer <= 0) {
        this.state = 'dash'; this.timer = 0.85;
        Particles.burst(this.x, this.y, 8, '#c79df0', 150, 4);
      }
    } else if (this.state === 'dash') {
      this.vx = this.dirX * 470; this.vy = this.dirY * 470;
      if (this.timer <= 0) { this.state = 'rest'; this.timer = 0.5; }
    } else {
      this.vx *= 0.85; this.vy *= 0.85;
      if (this.timer <= 0) { this.state = 'idle'; this.timer = rand(0.5, 1.2); }
    }
  }
  move(dt, room) {
    const wasDashing = this.state === 'dash';
    const normals = super.move(dt, room);
    if (wasDashing && normals.length) {
      this.state = 'rest'; this.timer = 0.6; this.vx = this.vy = 0;
      Particles.burst(this.x, this.y, 10, '#8b8095', 180, 4);
      Particles.sparks(this.x, this.y, 6, '#d6b8ff', 160);
    }
    return normals;
  }
  drawBody(ctx) {
    const shake = this.state === 'windup' ? Math.sin(this.wobble * 9) * 2.5 : 0;
    const x = this.x + shake;
    fillOrb(ctx, x, this.y, this.r, this.color);
    ctx.fillStyle = '#e6dcf2';
    for (let s = -1; s <= 1; s += 2) {
      ctx.beginPath();
      ctx.moveTo(x + s * this.r * 0.75, this.y - this.r * 0.5);
      ctx.lineTo(x + s * this.r * 0.3, this.y - this.r * 1.2);
      ctx.lineTo(x + s * this.r * 0.12, this.y - this.r * 0.6);
      ctx.closePath(); ctx.fill();
    }
    const hot = this.state === 'windup' || this.state === 'dash';
    fillCircle(ctx, x - 6, this.y - 2, 4.2, hot ? '#ffdd55' : '#fff');
    fillCircle(ctx, x + 6, this.y - 2, 4.2, hot ? '#ffdd55' : '#fff');
    fillCircle(ctx, x - 6, this.y - 2, 2, '#1a1420');
    fillCircle(ctx, x + 6, this.y - 2, 2, '#1a1420');
    if (hot) Renderer.addLight(x, this.y, 120, '#ffdd55', 0.45);
  }
}

/* 5. Hopper -- leaps in arcs, harmless in the air, lands hard. */
class Hopper extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 16, hp: 8 + f * 2.4, speed: 0, contactDamage: 1, color: '#d08a3c', name: 'Hopper' });
    this.state = 'crouch'; this.timer = rand(0.3, 0.9); this.hopT = 0;
  }
  behave(dt, room, game) {
    this.timer -= dt;
    if (this.state === 'crouch') {
      this.vx *= 0.8; this.vy *= 0.8;
      if (this.timer <= 0) {
        const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
        const power = rand(170, 260);
        this.vx = n.x * power; this.vy = n.y * power;
        this.state = 'air'; this.hopT = 0; this.timer = 0.62;
      }
    } else {
      this.hopT += dt;
      this.z = Math.sin((this.hopT / 0.62) * Math.PI) * 42;
      if (this.timer <= 0) {
        this.state = 'crouch'; this.timer = rand(0.35, 0.8); this.z = 0;
        Particles.burst(this.x, this.y + 10, 7, '#8a7a5a', 110, 3, { gravity: 300 });
      }
    }
  }
  drawBody(ctx, game) {
    const squash = this.state === 'crouch' ? 1 + Math.max(0, (0.3 - this.timer)) * 0.8 : 0.92;
    fillOrb(ctx, this.x, this.y - this.z, this.r, this.color, { squashX: squash, squashY: 1 / squash });
    this.drawEyes(ctx, game.player.x, game.player.y - this.z, this.r, { sy: -0.22 });
    ctx.fillStyle = shade(this.color, -40);
    ctx.fillRect(this.x - this.r * 0.8, this.y - this.z + this.r * 0.4, this.r * 0.4, this.r * 0.4);
    ctx.fillRect(this.x + this.r * 0.4, this.y - this.z + this.r * 0.4, this.r * 0.4, this.r * 0.4);
  }
}

/* 6. Orbiter -- circles you at arm's length, firing sideways. */
class Orbiter extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 14, hp: 7 + f * 2, speed: 150, color: '#4ec0b0', name: 'Orbiter' });
    this.flying = true;
    this.dir = chance(0.5) ? 1 : -1;
    this.cd = rand(0.8, 1.6);
    this.radius = rand(140, 200);
  }
  behave(dt, room, game) {
    const p = game.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const n = normalizeTo(this.x, this.y, p.x, p.y);
    const pull = clamp((d - this.radius) / 90, -1, 1);
    this.vx = (n.x * pull - n.y * this.dir) * this.speed;
    this.vy = (n.y * pull + n.x * this.dir) * this.speed;
    this.cd -= dt;
    if (this.cd <= 0) {
      this.cd = rand(1.1, 1.9);
      const sp = 230;
      room.projectiles.push(new Projectile(this.x, this.y, n.x * sp, n.y * sp,
        { r: 6.5, damage: 1, life: 2.2, color: '#7fe8d8' }));
    }
  }
  drawBody(ctx, game) {
    const a = this.wobble * 1.4;
    fillOrb(ctx, this.x, this.y, this.r, this.color);
    ctx.strokeStyle = rgba('#9ff0e4', 0.6);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(this.x, this.y, this.r + 7, (this.r + 7) * 0.4, a, 0, 6.3); ctx.stroke();
    this.drawEyes(ctx, game.player.x, game.player.y, this.r, { sx: 0.26, er: 0.17 });
    Renderer.addGlow(this.x, this.y, 36, this.color, 0.3);
  }
}

/* 7. Splitter -- a sack that becomes two sacks. */
class Splitter extends Enemy {
  constructor(x, y, f, tier) {
    const t = tier === undefined ? 0 : tier;
    super(x, y, {
      r: t === 0 ? 22 : 14,
      hp: (t === 0 ? 14 : 5) + f * (t === 0 ? 3 : 1.4),
      speed: t === 0 ? 48 : 86,
      contactDamage: 1, color: '#b8d04a', name: t === 0 ? 'Splitter' : 'Splitling'
    });
    this.tier = t; this.floorNum = f;
  }
  behave(dt, room, game) {
    const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
    this.vx = n.x * this.speed; this.vy = n.y * this.speed;
  }
  onDeath(game) {
    if (this.tier !== 0) return;
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * 6.28;
      const kid = new Splitter(this.x + Math.cos(a) * 16, this.y + Math.sin(a) * 16, this.floorNum, 1);
      kid.applyTheme(game.theme);
      kid.spawnT = 0.2;
      kid.knockX = Math.cos(a) * 160; kid.knockY = Math.sin(a) * 160;
      game.room.enemies.push(kid);
    }
    Particles.gibs(this.x, this.y, 10, this.color);
  }
  drawBody(ctx, game) {
    blobPath(ctx, this.x, this.y, this.r, 14, 0.07, this.wobble);
    const g = ctx.createRadialGradient(this.x - this.r * .3, this.y - this.r * .4, 2, this.x, this.y, this.r * 1.1);
    g.addColorStop(0, shade(this.color, 46)); g.addColorStop(1, shade(this.color, -42));
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2; ctx.stroke();
    this.drawEyes(ctx, game.player.x, game.player.y, this.r, { sx: 0.3, er: 0.16 });
  }
}

/* 8. Mortar -- rooted, lobs shells over the walls at where you'll be. */
class Mortar extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 20, hp: 16 + f * 4, speed: 0, contactDamage: 1, color: '#8a8f9c', name: 'Mortar', knockResist: 0.85 });
    this.cd = rand(1.2, 2.2);
  }
  behave(dt, room, game) {
    this.vx = this.vy = 0;
    this.cd -= dt;
    if (this.cd <= 0) {
      this.cd = rand(2.4, 3.6);
      const p = game.player;
      const lead = 0.5;
      room.shells.push(new Shell(this.x, this.y,
        clamp(p.x + p.vx * lead, TILE, ROOM_W - TILE),
        clamp(p.y + p.vy * lead, TILE, ROOM_H - TILE),
        { damage: 2, radius: 66, color: '#c08a3c' }));
      Particles.smoke(this.x, this.y - 10, 5, '#7a7482');
    }
  }
  drawBody(ctx) {
    ctx.fillStyle = shade(this.color, -30);
    roundRect(ctx, this.x - this.r, this.y - 2, this.r * 2, this.r * 0.9, 5); ctx.fill();
    fillOrb(ctx, this.x, this.y - 6, this.r * 0.8, this.color);
    ctx.save();
    ctx.translate(this.x, this.y - 8); ctx.rotate(-0.9);
    ctx.fillStyle = shade(this.color, -46);
    roundRect(ctx, -5, -this.r, 10, this.r, 3); ctx.fill();
    ctx.restore();
    if (this.cd < 0.5) Renderer.addLight(this.x, this.y, 80, '#ff9a3c', 0.5);
  }
}

/* 9. Wraith -- walks through walls, slow, cannot be knocked back. */
class Wraith extends Enemy {
  constructor(x, y, f) {
    super(x, y, {
      r: 17, hp: 10 + f * 3, speed: 58 + f * 3, color: '#b8c4e8',
      name: 'Wraith', spectral: true, knockResist: 1
    });
    this.flying = true;
  }
  behave(dt, room, game) {
    const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
    this.vx = n.x * this.speed; this.vy = n.y * this.speed;
  }
  drawBody(ctx, game) {
    const t = this.wobble;
    ctx.save();
    ctx.globalAlpha *= 0.85;
    blobPath(ctx, this.x, this.y - 2, this.r, 12, 0.1, t);
    const g = ctx.createRadialGradient(this.x, this.y - this.r * .4, 2, this.x, this.y, this.r * 1.3);
    g.addColorStop(0, '#e8eeff'); g.addColorStop(1, rgba(this.color, 0.15));
    ctx.fillStyle = g; ctx.fill();
    /* tattered tail */
    ctx.beginPath();
    ctx.moveTo(this.x - this.r * 0.8, this.y + 4);
    for (let i = 0; i <= 4; i++) {
      ctx.lineTo(this.x - this.r * 0.8 + (i / 4) * this.r * 1.6,
        this.y + 10 + Math.sin(t * 3 + i) * 5 + (i % 2 ? 7 : 0));
    }
    ctx.lineTo(this.x + this.r * 0.8, this.y + 2);
    ctx.closePath();
    ctx.fillStyle = rgba(this.color, 0.4); ctx.fill();
    ctx.restore();
    fillCircle(ctx, this.x - 5, this.y - 3, 3.4, '#2a3050');
    fillCircle(ctx, this.x + 5, this.y - 3, 3.4, '#2a3050');
    Renderer.addLight(this.x, this.y, 110, '#b8c4e8', 0.35);
  }
}

/* 10. Bomber -- runs at you, swells, detonates. */
class Bomber extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 16, hp: 6 + f * 1.8, speed: 96 + f * 5, color: '#e07a3c', name: 'Bomber' });
    this.fuse = -1;
  }
  behave(dt, room, game) {
    const p = game.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const n = normalizeTo(this.x, this.y, p.x, p.y);
    if (this.fuse < 0 && d < 74) { this.fuse = 0.85; }
    if (this.fuse >= 0) {
      this.fuse -= dt;
      this.vx = n.x * this.speed * 0.4; this.vy = n.y * this.speed * 0.4;
      if (this.fuse <= 0) { this.hp = 0; this.dead = true; this.onDeath(game); }
    } else {
      this.vx = n.x * this.speed; this.vy = n.y * this.speed;
    }
  }
  onDeath(game) {
    game.explode(this.x, this.y, 86, 2, false, { color: '#ff9a3c', enemyBlast: true });
  }
  drawBody(ctx, game) {
    const sw = this.fuse >= 0 ? 1 + (0.85 - this.fuse) * 0.5 : 1;
    const blink = this.fuse >= 0 && Math.floor(this.fuse * 12) % 2 === 0;
    fillOrb(ctx, this.x, this.y, this.r * sw, blink ? '#ffd0a0' : this.color);
    this.drawEyes(ctx, game.player.x, game.player.y, this.r);
    ctx.fillStyle = '#2a1a12';
    ctx.beginPath(); ctx.ellipse(this.x, this.y + this.r * 0.45, this.r * 0.3, this.r * 0.22, 0, 0, 6.3); ctx.fill();
    if (this.fuse >= 0) Renderer.addLight(this.x, this.y, 140, '#ff9a3c', 0.6);
  }
}

/* 11. Shielder -- plated toward you; flank it or it eats your tears. */
class Shielder extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 18, hp: 12 + f * 3.4, speed: 64, contactDamage: 1, color: '#7a8aa8', name: 'Shielder', knockResist: 0.5 });
    this.facing = 0;
    this.shieldHp = 10;        // it does not hold forever
  }
  behave(dt, room, game) {
    const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
    this.facing = lerpAngle(this.facing, Math.atan2(n.y, n.x), dt * 3.4);
    this.vx = n.x * this.speed; this.vy = n.y * this.speed;
  }
  /* Called by the combat code before applying damage. Flank it, or just
     keep shooting until the shield gives out. */
  blocks(px, py) {
    if (this.shieldHp <= 0) return false;
    const a = Math.atan2(py - this.y, px - this.x);
    let d = a - this.facing;
    while (d > Math.PI) d -= 6.283;
    while (d < -Math.PI) d += 6.283;
    if (Math.abs(d) >= 0.85) return false;
    this.shieldHp--;
    if (this.shieldHp <= 0) {
      Particles.gibs(this.x + Math.cos(this.facing) * 20, this.y + Math.sin(this.facing) * 20,
        10, '#d8dee8');
    }
    return true;
  }
  drawBody(ctx, game) {
    fillOrb(ctx, this.x, this.y, this.r, this.color);
    this.drawEyes(ctx, game.player.x, game.player.y, this.r, { er: 0.15 });
    if (this.shieldHp > 0) {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.facing);
      const wear = this.shieldHp / 10;
      const g = ctx.createLinearGradient(this.r * 0.4, 0, this.r * 1.5, 0);
      g.addColorStop(0, mixHex('#d8dee8', '#6b5a4a', 1 - wear));
      g.addColorStop(1, '#79808f');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, this.r + 8, -0.85, 0.85);
      ctx.arc(0, 0, this.r + 2, 0.85, -0.85, true);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#4a505c'; ctx.lineWidth = 2; ctx.stroke();
      /* it visibly splits as it takes hits */
      if (wear < 0.7) {
        ctx.strokeStyle = 'rgba(20,16,20,' + (1 - wear).toFixed(2) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(this.r + 2, -3); ctx.lineTo(this.r + 8, 2);
        ctx.moveTo(this.r + 3, 5); ctx.lineTo(this.r + 7, -4);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= 6.283;
  while (d < -Math.PI) d += 6.283;
  return a + d * clamp(t, 0, 1);
}

/* 12. Leech -- fast, weaving, fragile. */
class Leech extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 10, hp: 3 + f, speed: 180 + f * 8, color: '#c0407a', name: 'Leech' });
    this.phase = Math.random() * 6.28;
  }
  behave(dt, room, game) {
    const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
    this.phase += dt * 9;
    const s = Math.sin(this.phase) * 0.8;
    this.vx = (n.x - n.y * s) * this.speed;
    this.vy = (n.y + n.x * s) * this.speed;
  }
  drawBody(ctx) {
    const a = Math.atan2(this.vy, this.vx);
    ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(a);
    fillOrb(ctx, 0, 0, this.r, this.color, { squashX: 1.5, squashY: 0.8 });
    ctx.fillStyle = '#5c1030';
    ctx.beginPath(); ctx.ellipse(this.r * 1.2, 0, this.r * 0.4, this.r * 0.4, 0, 0, 6.3); ctx.fill();
    ctx.restore();
  }
}

/* 13. Spider -- scuttles in little bursts, never in a straight line. */
class Spider extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 12, hp: 5 + f * 1.6, speed: 260, color: '#5a4a6a', name: 'Spider' });
    this.cd = rand(0.2, 0.7); this.dashT = 0;
  }
  behave(dt, room, game) {
    this.cd -= dt;
    if (this.dashT > 0) {
      this.dashT -= dt;
      if (this.dashT <= 0) { this.vx = this.vy = 0; this.cd = rand(0.35, 0.8); }
    } else {
      this.vx *= 0.8; this.vy *= 0.8;
      if (this.cd <= 0) {
        const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
        const a = Math.atan2(n.y, n.x) + rand(-0.9, 0.9);
        this.vx = Math.cos(a) * this.speed; this.vy = Math.sin(a) * this.speed;
        this.dashT = rand(0.14, 0.28);
      }
    }
  }
  drawBody(ctx) {
    const legPhase = this.wobble * 2.4;
    ctx.strokeStyle = shade(this.color, -24); ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      for (let s = -1; s <= 1; s += 2) {
        const a = (i / 4) * 1.6 - 0.8;
        const sw = Math.sin(legPhase + i) * 3;
        ctx.beginPath();
        ctx.moveTo(this.x, this.y);
        ctx.lineTo(this.x + s * (12 + i * 1.5), this.y + Math.sin(a) * 12 + sw);
        ctx.stroke();
      }
    }
    fillOrb(ctx, this.x, this.y, this.r, this.color, { squashX: 1.1, squashY: 0.9 });
    fillCircle(ctx, this.x - 3, this.y - 3, 2, '#ff4a6a');
    fillCircle(ctx, this.x + 3, this.y - 3, 2, '#ff4a6a');
  }
}

/* 14. Hexer -- blinks around the room and throws seeking hexes. */
class Hexer extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 16, hp: 10 + f * 3, speed: 30, color: '#8a4ad0', name: 'Hexer', knockResist: 0.6 });
    this.cd = rand(1.4, 2.4); this.blinkT = rand(2.5, 4.5); this.fade = 1;
  }
  behave(dt, room, game) {
    this.vx = this.vy = 0;
    this.cd -= dt; this.blinkT -= dt;

    if (this.blinkT <= 0) {
      this.blinkT = rand(3, 5);
      Particles.burst(this.x, this.y, 14, '#b47aff', 170, 4, { glow: true });
      const p = game.player;
      for (let tries = 0; tries < 20; tries++) {
        const a = Math.random() * 6.28;
        const d = rand(150, 280);
        const nx = clamp(p.x + Math.cos(a) * d, TILE + 30, ROOM_W - TILE - 30);
        const ny = clamp(p.y + Math.sin(a) * d, TILE + 30, ROOM_H - TILE - 30);
        if (!room.blockedAt(nx, ny, this.r)) { this.x = nx; this.y = ny; break; }
      }
      Particles.burst(this.x, this.y, 14, '#b47aff', 170, 4, { glow: true });
    }

    if (this.cd <= 0) {
      this.cd = rand(1.8, 2.8);
      const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
      room.projectiles.push(new Projectile(this.x, this.y, n.x * 150, n.y * 150, {
        r: 9, damage: 1, life: 4, color: '#c47aff',
        fx: { homing: 0.42, knock: 1 }
      }));
    }
  }
  drawBody(ctx, game) {
    const t = this.wobble;
    ctx.save();
    /* hood */
    ctx.fillStyle = shade(this.color, -30);
    ctx.beginPath();
    ctx.moveTo(this.x, this.y - this.r * 1.5);
    ctx.quadraticCurveTo(this.x + this.r * 1.2, this.y + this.r * 0.3, this.x + this.r * 0.8, this.y + this.r);
    ctx.lineTo(this.x - this.r * 0.8, this.y + this.r);
    ctx.quadraticCurveTo(this.x - this.r * 1.2, this.y + this.r * 0.3, this.x, this.y - this.r * 1.5);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#120a1a';
    ctx.beginPath(); ctx.ellipse(this.x, this.y - this.r * 0.15, this.r * 0.55, this.r * 0.62, 0, 0, 6.3); ctx.fill();
    fillCircle(ctx, this.x - 4, this.y - this.r * 0.2, 2.6, '#ff6ad0');
    fillCircle(ctx, this.x + 4, this.y - this.r * 0.2, 2.6, '#ff6ad0');
    ctx.restore();
    /* floating sigils */
    for (let i = 0; i < 3; i++) {
      const a = t * 1.2 + i * 2.1;
      const px = this.x + Math.cos(a) * (this.r + 11);
      const py = this.y + Math.sin(a) * (this.r + 7) - 6;
      fillCircle(ctx, px, py, 2.6, '#c47aff');
      Renderer.addGlow(px, py, 14, '#c47aff', 0.5);
    }
    Renderer.addLight(this.x, this.y, 120, '#8a4ad0', 0.4);
  }
}

/* 15. Grub -- slow, fat, leaves a burning trail of slime. */
class Grub extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 21, hp: 20 + f * 5, speed: 38, contactDamage: 1, color: '#c2a85a', name: 'Grub', knockResist: 0.6 });
    this.drip = 0;
  }
  behave(dt, room, game) {
    const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
    this.vx = n.x * this.speed; this.vy = n.y * this.speed;
    this.drip -= dt;
    if (this.drip <= 0) {
      this.drip = 0.5;
      room.hazards.push(new SlimePool(this.x, this.y));
    }
  }
  drawBody(ctx, game) {
    const seg = 3;
    for (let i = seg; i >= 0; i--) {
      const off = Math.sin(this.wobble - i * 0.7) * 4;
      fillOrb(ctx, this.x - i * 7 + off, this.y + i * 2, this.r - i * 3.4, shade(this.color, -i * 8));
    }
    this.drawEyes(ctx, game.player.x, game.player.y, this.r, { sx: 0.26, sy: -0.2, er: 0.14 });
  }
}

/* 16. Boomfly -- ricochets fast, explodes when killed. */
class Boomfly extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 13, hp: 5 + f * 1.5, speed: 210 + f * 10, color: '#d04a4a', name: 'Boomfly' });
    this.flying = true;
    const a = choice([0.78, 2.36, 3.93, 5.5]);
    this.vx = Math.cos(a) * this.speed; this.vy = Math.sin(a) * this.speed;
  }
  behave() { /* pure ballistics */ }
  move(dt, room) {
    const normals = super.move(dt, room);
    for (let i = 0; i < normals.length; i++) {
      const n = normals[i];
      const dot = this.vx * n.x + this.vy * n.y;
      if (dot < 0) { this.vx -= 2 * dot * n.x; this.vy -= 2 * dot * n.y; }
    }
    return normals;
  }
  onDeath(game) {
    game.explode(this.x, this.y, 80, 2, false, { color: '#ff6a4a', enemyBlast: true });
  }
  drawBody(ctx) {
    const w = Math.sin(this.wobble * 3) * 5;
    ctx.fillStyle = 'rgba(255,190,190,0.45)';
    ctx.beginPath(); ctx.ellipse(this.x - 11, this.y - 4 + w * .3, 9, 5, -.5, 0, 6.3); ctx.fill();
    ctx.beginPath(); ctx.ellipse(this.x + 11, this.y - 4 - w * .3, 9, 5, .5, 0, 6.3); ctx.fill();
    fillOrb(ctx, this.x, this.y, this.r, this.color);
    fillCircle(ctx, this.x, this.y, this.r * 0.4, '#ffdc6a');
    Renderer.addGlow(this.x, this.y, 30, '#ff6a4a', 0.4);
  }
}

/* 17. Hive -- rooted sack that keeps coughing up flies. */
class Hive extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 24, hp: 22 + f * 5, speed: 0, contactDamage: 1, color: '#9c8a5a', name: 'Hive', knockResist: 1 });
    this.flying = true;
    this.cd = 2;
    this.brood = 10;          // it cannot breed forever
    this.floorNum = f;
  }
  behave(dt, room, game) {
    this.vx = this.vy = 0;
    this.cd -= dt;
    const flies = room.enemies.filter(function (e) { return e.name.indexOf('Fly') >= 0; }).length;
    if (this.cd <= 0 && flies < 6 && this.brood > 0) {
      this.brood--;
      this.cd = rand(2.2, 3.4);
      const a = Math.random() * 6.28;
      const f = new Fly(this.x + Math.cos(a) * 26, this.y + Math.sin(a) * 26, this.floorNum);
      f.applyTheme(game.theme);
      f.spawnT = 0.25;
      room.enemies.push(f);
      Particles.burst(this.x, this.y, 8, '#6a5a3a', 140, 3);
    }
  }
  drawBody(ctx) {
    blobPath(ctx, this.x, this.y, this.r, 16, 0.08, this.wobble * 0.4);
    const g = ctx.createRadialGradient(this.x - 8, this.y - 10, 3, this.x, this.y, this.r * 1.2);
    g.addColorStop(0, shade(this.color, 40)); g.addColorStop(1, shade(this.color, -46));
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 2; ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const a = i * 1.25 + this.wobble * 0.2;
      fillCircle(ctx, this.x + Math.cos(a) * this.r * 0.5, this.y + Math.sin(a) * this.r * 0.5, 4, '#2d2416');
    }
  }
}

/* 18. Sentinel -- hovers at range and fires a three-way spread. */
class Sentinel extends Enemy {
  constructor(x, y, f) {
    super(x, y, { r: 17, hp: 13 + f * 3.4, speed: 70, color: '#c0c6d8', name: 'Sentinel', knockResist: 0.3 });
    this.flying = true;
    this.cd = rand(1.2, 2.2); this.charge = 0;
  }
  behave(dt, room, game) {
    const p = game.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const n = normalizeTo(this.x, this.y, p.x, p.y);
    const want = d < 200 ? -1 : (d > 300 ? 1 : 0);
    this.vx = (n.x * want - n.y * 0.4) * this.speed;
    this.vy = (n.y * want + n.x * 0.4) * this.speed;
    if (this.charge > 0) {
      this.charge -= dt;
      this.vx *= 0.2; this.vy *= 0.2;
      if (this.charge <= 0) {
        const base = Math.atan2(n.y, n.x);
        for (let i = -1; i <= 1; i++) {
          const a = base + i * 0.26;
          room.projectiles.push(new Projectile(this.x, this.y, Math.cos(a) * 280, Math.sin(a) * 280,
            { r: 6, damage: 1, life: 2.4, color: '#9fd8ff' }));
        }
      }
      return;
    }
    this.cd -= dt;
    if (this.cd <= 0) { this.cd = rand(2.2, 3.2); this.charge = 0.5; }
  }
  drawBody(ctx, game) {
    const a = this.wobble * 0.8;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(a);
    ctx.fillStyle = shade(this.color, -34);
    star(ctx, 0, 0, this.r + 6, this.r * 0.5, 3, 0);
    ctx.fill();
    ctx.restore();
    fillOrb(ctx, this.x, this.y, this.r * 0.72, this.color);
    const c = this.charge > 0 ? '#ffe36a' : '#4a9fd8';
    fillCircle(ctx, this.x, this.y, this.r * 0.3, c);
    Renderer.addGlow(this.x, this.y, 26, c, 0.5);
    if (this.charge > 0) Renderer.addLight(this.x, this.y, 130, '#ffe36a', 0.5);
  }
}

/* ---- factory ----------------------------------------------------------- */
const ENEMY_CLASSES = {
  gaper: Gaper, fly: Fly, spitter: Spitter, charger: Charger, hopper: Hopper,
  orbiter: Orbiter, splitter: Splitter, mortar: Mortar, wraith: Wraith,
  bomber: Bomber, shielder: Shielder, leech: Leech, spider: Spider,
  hexer: Hexer, grub: Grub, boomfly: Boomfly, hive: Hive, sentinel: Sentinel
};

function makeEnemy(type, x, y, floorNum, theme) {
  const C = ENEMY_CLASSES[type] || Gaper;
  const e = new C(x, y, floorNum);
  if (theme) {
    e.maxHp = Math.round(e.maxHp * theme.hpMul);
    e.hp = e.maxHp;
    e.speed *= theme.speedMul;
    e.applyTheme(theme);
  }
  return e;
}

/* Which enemies can turn up on a floor. Later floors unlock the nastier
   ones and the themes bias the mix toward their own flavour. */
function enemyPoolForFloor(floorNum, theme) {
  const pool = ['gaper', 'gaper', 'fly', 'fly', 'spitter', 'hopper', 'leech'];
  if (floorNum >= 2) pool.push('charger', 'spider', 'orbiter', 'splitter');
  if (floorNum >= 3) pool.push('boomfly', 'shielder', 'bomber', 'sentinel');
  if (floorNum >= 4) pool.push('mortar', 'wraith', 'hexer', 'grub', 'hive');
  if (floorNum >= 5) pool.push('hexer', 'shielder', 'mortar');

  switch (theme && theme.id) {
    case 'caves': pool.push('leech', 'leech', 'orbiter', 'splitter'); break;
    case 'catacombs': pool.push('wraith', 'wraith', 'spider', 'hexer'); break;
    case 'depths': pool.push('mortar', 'sentinel', 'charger', 'shielder'); break;
    case 'womb': pool.push('grub', 'splitter', 'hive', 'spitter'); break;
    case 'hell': pool.push('boomfly', 'bomber', 'hexer', 'charger'); break;
  }
  return pool;
}
