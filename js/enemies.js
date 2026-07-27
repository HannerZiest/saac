/* =========================================================================
   enemies.js -- enemy base class and the regular enemy types.

     Gaper   (chaser)   walks straight at the player.
     Fly     (wanderer) drifts randomly and ricochets off walls.
     Spitter (shooter)  keeps its distance and fires aimed shots.
     Charger (dasher)   winds up, then dashes in a straight line.

   All of them deal contact damage. Combat resolution (tears hitting
   enemies, enemies touching the player) lives in game.js.
   ========================================================================= */

class Enemy {
  constructor(x, y, opts) {
    const o = opts || {};
    this.x = x;
    this.y = y;
    this.r = o.r || 16;
    this.maxHp = o.hp || 6;
    this.hp = this.maxHp;
    this.speed = o.speed || 70;
    this.contactDamage = o.contactDamage || 1;
    this.name = o.name || 'enemy';
    this.color = o.color || '#d0455a';
    this.dead = false;
    this.vx = 0;
    this.vy = 0;
    this.knockX = 0;
    this.knockY = 0;
    this.hitFlash = 0;
    this.wobble = Math.random() * Math.PI * 2;
    this.spawnT = 0.35;   // brief "rising out of the floor" delay
  }

  hurt(damage, dirX, dirY) {
    this.hp -= damage;
    this.hitFlash = 0.12;
    this.knockX += (dirX || 0) * 210;
    this.knockY += (dirY || 0) * 210;
    if (this.hp <= 0) this.dead = true;
  }

  /* Shared physics: velocity + knockback, then push out of solids.
     Returns the list of collision normals from this step. */
  move(dt, room) {
    this.x += (this.vx + this.knockX) * dt;
    this.y += (this.vy + this.knockY) * dt;

    const decay = Math.max(0, 1 - 9 * dt);
    this.knockX *= decay;
    this.knockY *= decay;

    const normals = [];
    const solids = room.getSolids();
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < solids.length; i++) {
        const n = resolveCircleRect(this, solids[i]);
        if (n && pass === 0) normals.push(n);
      }
    }
    /* Belt and braces: never allow an enemy outside the interior. */
    this.x = clamp(this.x, TILE + this.r * 0.2, ROOM_W - TILE - this.r * 0.2);
    this.y = clamp(this.y, TILE + this.r * 0.2, ROOM_H - TILE - this.r * 0.2);
    return normals;
  }

  update(dt, room, game) {
    if (this.hitFlash > 0) this.hitFlash -= dt;
    this.wobble += dt * 6;
    if (this.spawnT > 0) {
      this.spawnT -= dt;
      this.vx = this.vy = 0;
      this.move(dt, room);
      return;
    }
    this.behave(dt, room, game);
    this.move(dt, room);
  }

  behave() { /* overridden */ }

  /* Little helper for subclasses that draw eyes. */
  drawEyes(ctx, px, py, size) {
    const n = normalizeTo(this.x, this.y, px, py);
    fillCircle(ctx, this.x - size * 0.32 + n.x * 2, this.y - size * 0.1 + n.y * 2, size * 0.2, '#fff');
    fillCircle(ctx, this.x + size * 0.32 + n.x * 2, this.y - size * 0.1 + n.y * 2, size * 0.2, '#fff');
    fillCircle(ctx, this.x - size * 0.32 + n.x * 4, this.y - size * 0.1 + n.y * 4, size * 0.1, '#1a1420');
    fillCircle(ctx, this.x + size * 0.32 + n.x * 4, this.y - size * 0.1 + n.y * 4, size * 0.1, '#1a1420');
  }

  drawShadowAndFlash(ctx, drawBody) {
    const scale = this.spawnT > 0 ? clamp(1 - this.spawnT / 0.35, 0.15, 1) : 1;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + this.r * 0.85, this.r * 0.8, this.r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    if (scale < 1) {
      ctx.translate(this.x, this.y);
      ctx.scale(scale, scale);
      ctx.translate(-this.x, -this.y);
      ctx.globalAlpha = scale;
    }
    drawBody();
    if (this.hitFlash > 0) {
      ctx.globalAlpha = 0.75;
      fillCircle(ctx, this.x, this.y, this.r, '#ffffff');
    }
    ctx.restore();
  }
}

/* ---- Gaper: relentless chaser ------------------------------------------ */
class Gaper extends Enemy {
  constructor(x, y, floor) {
    super(x, y, {
      r: 17,
      hp: 7 + (floor - 1) * 2.5,
      speed: 78 + (floor - 1) * 6,
      contactDamage: 1,
      name: 'gaper',
      color: '#e05c62'
    });
  }

  behave(dt, room, game) {
    const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
    /* a little sine wobble so they don't move in perfect lines */
    const wob = Math.sin(this.wobble * 0.5) * 0.25;
    this.vx = (n.x + -n.y * wob) * this.speed;
    this.vy = (n.y + n.x * wob) * this.speed;
  }

  draw(ctx, game) {
    this.drawShadowAndFlash(ctx, () => {
      const r = this.r + Math.sin(this.wobble) * 0.8;
      fillCircle(ctx, this.x, this.y, r, this.color);
      fillCircle(ctx, this.x, this.y + r * 0.25, r * 0.85, '#c94a52');
      this.drawEyes(ctx, game.player.x, game.player.y, this.r);
      /* gaping mouth */
      ctx.fillStyle = '#3a0c12';
      ctx.beginPath();
      ctx.ellipse(this.x, this.y + r * 0.42, r * 0.34, r * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

/* ---- Fly: random drifter that bounces off walls ------------------------ */
class Fly extends Enemy {
  constructor(x, y, floor) {
    super(x, y, {
      r: 11,
      hp: 4 + (floor - 1) * 1.5,
      speed: 132 + (floor - 1) * 8,
      contactDamage: 1,
      name: 'fly',
      color: '#3d3a46'
    });
    const a = Math.random() * Math.PI * 2;
    this.vx = Math.cos(a) * this.speed;
    this.vy = Math.sin(a) * this.speed;
    this.turnIn = rand(0.5, 1.2);
  }

  behave(dt, room, game) {
    this.turnIn -= dt;
    if (this.turnIn <= 0) {
      this.turnIn = rand(0.5, 1.3);
      /* mostly random, but nudged toward the player so it stays a threat */
      const a = Math.random() * Math.PI * 2;
      const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
      const bias = 0.35;
      let vx = Math.cos(a) * (1 - bias) + n.x * bias;
      let vy = Math.sin(a) * (1 - bias) + n.y * bias;
      const len = Math.hypot(vx, vy) || 1;
      this.vx = vx / len * this.speed;
      this.vy = vy / len * this.speed;
    }
  }

  update(dt, room, game) {
    if (this.hitFlash > 0) this.hitFlash -= dt;
    this.wobble += dt * 22;
    if (this.spawnT > 0) { this.spawnT -= dt; this.move(dt, room); return; }
    this.behave(dt, room, game);
    const normals = this.move(dt, room);
    /* ricochet */
    for (let i = 0; i < normals.length; i++) {
      const n = normals[i];
      const dot = this.vx * n.x + this.vy * n.y;
      if (dot < 0) {
        this.vx -= 2 * dot * n.x;
        this.vy -= 2 * dot * n.y;
      }
    }
  }

  draw(ctx) {
    this.drawShadowAndFlash(ctx, () => {
      const w = Math.sin(this.wobble) * 5;
      /* wings */
      ctx.fillStyle = 'rgba(220,225,240,0.55)';
      ctx.beginPath();
      ctx.ellipse(this.x - 10, this.y - 4 + w * 0.3, 8, 4.5, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(this.x + 10, this.y - 4 - w * 0.3, 8, 4.5, 0.5, 0, Math.PI * 2);
      ctx.fill();
      /* body */
      fillCircle(ctx, this.x, this.y, this.r, this.color);
      fillCircle(ctx, this.x - 3.5, this.y - 2, 3, '#e8e3ee');
      fillCircle(ctx, this.x + 3.5, this.y - 2, 3, '#e8e3ee');
      fillCircle(ctx, this.x - 3.5, this.y - 2, 1.5, '#12101a');
      fillCircle(ctx, this.x + 3.5, this.y - 2, 1.5, '#12101a');
    });
  }
}

/* ---- Spitter: keeps range and shoots ----------------------------------- */
class Spitter extends Enemy {
  constructor(x, y, floor) {
    super(x, y, {
      r: 18,
      hp: 9 + (floor - 1) * 3,
      speed: 52,
      contactDamage: 1,
      name: 'spitter',
      color: '#6fae4e'
    });
    this.cd = rand(0.9, 1.9);
    this.telegraph = 0;
    this.preferred = 230;
  }

  behave(dt, room, game) {
    const p = game.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const n = normalizeTo(this.x, this.y, p.x, p.y);

    if (this.telegraph > 0) {
      /* stand still while puffing up to shoot */
      this.telegraph -= dt;
      this.vx = this.vy = 0;
      if (this.telegraph <= 0) this.shoot(game);
      return;
    }

    let move = 0;
    if (d > this.preferred + 40) move = 1;
    else if (d < this.preferred - 60) move = -1;
    /* strafe a little so it isn't a sitting duck */
    const strafe = Math.sin(this.wobble * 0.35) * 0.55;
    this.vx = (n.x * move + -n.y * strafe) * this.speed;
    this.vy = (n.y * move + n.x * strafe) * this.speed;

    this.cd -= dt;
    if (this.cd <= 0) {
      this.cd = rand(1.7, 2.5);
      this.telegraph = 0.42;
    }
  }

  shoot(game) {
    const p = game.player;
    const n = normalizeTo(this.x, this.y, p.x, p.y);
    if (n.x === 0 && n.y === 0) return;
    const sp = 250;
    game.room.projectiles.push(new Projectile(this.x, this.y, n.x * sp, n.y * sp, {
      r: 8,
      damage: 1,
      life: 2.6,
      friendly: false,
      color: '#a8e05a'
    }));
    Particles.splash(this.x + n.x * 12, this.y + n.y * 12, '#a8e05a');
  }

  draw(ctx, game) {
    this.drawShadowAndFlash(ctx, () => {
      const puff = this.telegraph > 0 ? 1 + (0.42 - this.telegraph) * 0.9 : 1;
      const r = this.r * puff;
      fillCircle(ctx, this.x, this.y, r, this.color);
      fillCircle(ctx, this.x, this.y + r * 0.22, r * 0.8, '#5c9642');
      /* warts */
      fillCircle(ctx, this.x - r * 0.5, this.y + r * 0.4, r * 0.16, '#4c8036');
      fillCircle(ctx, this.x + r * 0.55, this.y + r * 0.18, r * 0.13, '#4c8036');
      this.drawEyes(ctx, game.player.x, game.player.y, this.r);
      ctx.fillStyle = this.telegraph > 0 ? '#d8ff8a' : '#2c4418';
      ctx.beginPath();
      ctx.ellipse(this.x, this.y + r * 0.45, r * 0.3, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

/* ---- Charger: winds up, then dashes ------------------------------------ */
class Charger extends Enemy {
  constructor(x, y, floor) {
    super(x, y, {
      r: 19,
      hp: 11 + (floor - 1) * 3,
      speed: 60,
      contactDamage: 2,
      name: 'charger',
      color: '#9a5ad0'
    });
    this.state = 'idle';    // idle -> windup -> dash -> rest
    this.timer = rand(0.4, 1.1);
    this.dirX = 0;
    this.dirY = 0;
  }

  behave(dt, room, game) {
    const p = game.player;
    this.timer -= dt;

    if (this.state === 'idle') {
      const n = normalizeTo(this.x, this.y, p.x, p.y);
      this.vx = n.x * this.speed;
      this.vy = n.y * this.speed;
      if (this.timer <= 0) {
        this.state = 'windup';
        this.timer = 0.55;
        this.vx = this.vy = 0;
      }
    } else if (this.state === 'windup') {
      this.vx = this.vy = 0;
      const n = normalizeTo(this.x, this.y, p.x, p.y);
      /* keep aiming until the last moment */
      if (this.timer > 0.12) { this.dirX = n.x; this.dirY = n.y; }
      if (this.timer <= 0) {
        this.state = 'dash';
        this.timer = 0.85;
        Particles.burst(this.x, this.y, 8, '#c79df0', 150, 4);
      }
    } else if (this.state === 'dash') {
      this.vx = this.dirX * 460;
      this.vy = this.dirY * 460;
      if (this.timer <= 0) { this.state = 'rest'; this.timer = 0.5; }
    } else {
      this.vx *= 0.85;
      this.vy *= 0.85;
      if (this.timer <= 0) { this.state = 'idle'; this.timer = rand(0.5, 1.2); }
    }
  }

  update(dt, room, game) {
    const wasDashing = this.state === 'dash';
    if (this.hitFlash > 0) this.hitFlash -= dt;
    this.wobble += dt * 6;
    if (this.spawnT > 0) { this.spawnT -= dt; this.move(dt, room); return; }
    this.behave(dt, room, game);
    const normals = this.move(dt, room);
    if (wasDashing && normals.length) {
      /* slam into the wall and stagger */
      this.state = 'rest';
      this.timer = 0.6;
      this.vx = this.vy = 0;
      Particles.burst(this.x, this.y, 10, '#8b8095', 180, 4);
      if (game) game.shake(6);
    }
  }

  draw(ctx, game) {
    this.drawShadowAndFlash(ctx, () => {
      const shake = this.state === 'windup' ? Math.sin(this.wobble * 9) * 2.5 : 0;
      const x = this.x + shake;
      fillCircle(ctx, x, this.y, this.r, this.color);
      fillCircle(ctx, x, this.y + this.r * 0.2, this.r * 0.82, '#83489f');
      /* horns */
      ctx.fillStyle = '#e6dcf2';
      ctx.beginPath();
      ctx.moveTo(x - this.r * 0.75, this.y - this.r * 0.5);
      ctx.lineTo(x - this.r * 0.3, this.y - this.r * 1.15);
      ctx.lineTo(x - this.r * 0.12, this.y - this.r * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + this.r * 0.75, this.y - this.r * 0.5);
      ctx.lineTo(x + this.r * 0.3, this.y - this.r * 1.15);
      ctx.lineTo(x + this.r * 0.12, this.y - this.r * 0.6);
      ctx.closePath();
      ctx.fill();
      /* angry eyes */
      const c = this.state === 'windup' || this.state === 'dash' ? '#ffdd55' : '#fff';
      fillCircle(ctx, x - 6, this.y - 2, 4, c);
      fillCircle(ctx, x + 6, this.y - 2, 4, c);
      fillCircle(ctx, x - 6, this.y - 2, 2, '#1a1420');
      fillCircle(ctx, x + 6, this.y - 2, 2, '#1a1420');
    });
  }
}

/* ---- Factory ------------------------------------------------------------ */
const ENEMY_CLASSES = {
  gaper: Gaper,
  fly: Fly,
  spitter: Spitter,
  charger: Charger
};

function makeEnemy(type, x, y, floor) {
  const C = ENEMY_CLASSES[type] || Gaper;
  return new C(x, y, floor);
}

/* Which enemy types can appear on a given floor. */
function enemyPoolForFloor(floor) {
  const pool = ['gaper', 'gaper', 'fly', 'fly', 'spitter'];
  if (floor >= 2) pool.push('spitter', 'charger');
  if (floor >= 3) pool.push('charger', 'gaper');
  return pool;
}
