/* =========================================================================
   law.js -- crime and punishment.

   Innocents wander the dungeon minding their own business. They do not
   stop a room from clearing and they cannot hurt you. Shoot one and the
   door bursts open: police come through it, and your wanted level climbs.

   Wanted level is five stars in the corner of the HUD. It decays on its
   own, and the dice are rolled once per room you walk into: each star is a
   2.5% chance that a squad kicks the door in behind you.
   ========================================================================= */

const WANTED_MAX = 5;
const WANTED_CHANCE_PER_STAR = 0.025;   // per star, rolled once per room
const WANTED_DECAY_TIME = 40;           // seconds of good behaviour per star

class Wanted {
  constructor() {
    this.stars = 0;
    this.decay = WANTED_DECAY_TIME;
    this.flash = 0;
    this.lastGain = 0;
    this.copHeatRoom = null;    // cop kills raise the heat once per room, not once per cop
  }

  reset() {
    this.stars = 0;
    this.decay = WANTED_DECAY_TIME;
    this.flash = 0;
    this.copHeatRoom = null;
  }

  /* Commit a crime. `heatResist` from items can let one slide. */
  crime(amount, game) {
    const p = game.player;
    if (p.heatResist > 0 && chance(0.35 * p.heatResist)) return false;
    const before = this.stars;
    this.stars = Math.min(WANTED_MAX, this.stars + amount);
    this.decay = WANTED_DECAY_TIME;
    this.flash = 1.2;
    this.lastGain = game.time;
    return this.stars > before;
  }

  /* Killing officers is its own crime, but a firefight is one incident:
     only the first body in a given room counts. */
  copKill(game) {
    const key = game.room ? game.room.key : 'none';
    if (this.copHeatRoom === key) return false;
    this.copHeatRoom = key;
    return this.crime(1, game);
  }

  /* The only thing that happens on a clock is cooling off. */
  update(dt, game) {
    if (this.flash > 0) this.flash -= dt;
    if (this.stars <= 0) return;
    this.decay -= dt;
    if (this.decay <= 0) {
      this.decay = WANTED_DECAY_TIME;
      this.stars--;
    }
  }

  /* Rolled once, on walking into a room. */
  rollForRoom(game) {
    if (this.stars <= 0) return false;
    if (!chance(this.stars * WANTED_CHANCE_PER_STAR)) return false;
    game.spawnPoliceSquad(this.stars >= 4 ? 4 : 3, 'patrol');
    return true;
  }
}

/* ---- Innocent ----------------------------------------------------------
   Harmless. Does not count toward clearing a room. Shooting it is the
   single worst idea available to you at any given moment. */
class Innocent extends Enemy {
  constructor(x, y, f) {
    super(x, y, {
      r: 14, hp: 6, speed: 52, contactDamage: 0,
      color: '#f0d8b8', name: 'Innocent', countsForClear: false
    });
    this.isInnocent = true;
    this.panic = 0;
    this.wandering = rand(0.5, 1.5);
    this.dirA = Math.random() * 6.28;
    this.blink = rand(1, 4);
    this.reported = false;
  }

  hurt(damage, dirX, dirY, game) {
    const wasAlive = !this.dead;
    if (game && !this.reported) {
      this.reported = true;
      game.witnessCrime(this, 'assault');
    }
    this.panic = 6;
    super.hurt(damage, dirX, dirY, game);
    if (wasAlive && this.dead && game) game.witnessCrime(this, 'murder');
  }

  behave(dt, room, game) {
    this.blink -= dt;
    if (this.blink < -0.14) this.blink = rand(1.6, 5);

    if (this.panic > 0) {
      this.panic -= dt;
      const n = normalizeTo(game.player.x, game.player.y, this.x, this.y);
      this.vx = n.x * this.speed * 2.3;
      this.vy = n.y * this.speed * 2.3;
      return;
    }
    this.wandering -= dt;
    if (this.wandering <= 0) {
      this.wandering = rand(0.8, 2.2);
      this.dirA = Math.random() * 6.28;
      if (chance(0.3)) { this.vx = this.vy = 0; return; }
    }
    this.vx = Math.cos(this.dirA) * this.speed;
    this.vy = Math.sin(this.dirA) * this.speed;
  }

  drawBody(ctx, game) {
    const bob = Math.sin(this.wobble * 0.8) * 1.6;
    /* little round body with a bobble hat so it never reads as a monster */
    fillOrb(ctx, this.x, this.y + bob, this.r, this.color, { glossA: 0.3 });
    ctx.fillStyle = '#5a8ad0';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y - this.r * 0.72 + bob, this.r * 0.82, this.r * 0.42, 0, Math.PI, 0);
    ctx.fill();
    fillCircle(ctx, this.x, this.y - this.r * 1.1 + bob, 3.6, '#e8eef8');

    const closed = this.blink < 0;
    if (closed) {
      ctx.strokeStyle = '#3a2f28'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(this.x - 7, this.y + bob); ctx.lineTo(this.x - 2, this.y + bob);
      ctx.moveTo(this.x + 2, this.y + bob); ctx.lineTo(this.x + 7, this.y + bob);
      ctx.stroke();
    } else {
      fillCircle(ctx, this.x - 4.6, this.y + bob - 1, 3.4, '#fff');
      fillCircle(ctx, this.x + 4.6, this.y + bob - 1, 3.4, '#fff');
      fillCircle(ctx, this.x - 4.6, this.y + bob - 1, 1.7, '#2a2230');
      fillCircle(ctx, this.x + 4.6, this.y + bob - 1, 1.7, '#2a2230');
    }
    if (this.panic > 0) {
      drawText(ctx, '!', this.x, this.y - this.r - 14, {
        font: 'bold 20px "Courier New", monospace', color: '#ffe36a', align: 'center'
      });
    }
    /* a small mouth, so you feel it */
    ctx.strokeStyle = '#8a6a52'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(this.x, this.y + 5 + bob, 3.5, this.panic > 0 ? 0 : 0.3, this.panic > 0 ? 3.14 : 2.84);
    ctx.stroke();
  }
}

/* ---- Police ------------------------------------------------------------
   Fires at your own base fire rate. They do not block a room from
   clearing -- you are allowed to run. */
class Police extends Enemy {
  constructor(x, y, f) {
    super(x, y, {
      r: 16, hp: 14 + f * 2, speed: 118, contactDamage: 1,
      color: '#2f4a84', name: 'Officer', countsForClear: false
    });
    this.isPolice = true;
    this.cd = rand(0.4, 1.2);
    this.fireRate = 0.77;           // about a third of the player's rate
    this.preferred = 190;
    this.muzzle = 0;
  }

  onDeath(game) { if (game) game.witnessCrime(this, 'copkill'); }

  behave(dt, room, game) {
    const p = game.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const n = normalizeTo(this.x, this.y, p.x, p.y);
    const want = d > this.preferred + 40 ? 1 : (d < this.preferred - 70 ? -1 : 0);
    const strafe = Math.sin(this.wobble * 0.5) * 0.5;
    this.vx = (n.x * want - n.y * strafe) * this.speed;
    this.vy = (n.y * want + n.x * strafe) * this.speed;

    if (this.muzzle > 0) this.muzzle -= dt;
    this.cd -= dt;
    if (this.cd <= 0 && d < 460) {
      this.cd = 1 / this.fireRate;
      this.muzzle = 0.07;
      const a = Math.atan2(n.y, n.x) + rand(-0.05, 0.05);
      room.projectiles.push(new Projectile(this.x + n.x * 16, this.y + n.y * 16,
        Math.cos(a) * 430, Math.sin(a) * 430,
        { r: 5, damage: 1, life: 1.6, color: '#ffd27a' }));
      Particles.sparks(this.x + n.x * 20, this.y + n.y * 20, 3, '#ffd27a', 120);
    }
  }

  drawBody(ctx, game) {
    const p = game.player;
    const n = normalizeTo(this.x, this.y, p.x, p.y);
    /* torso */
    ctx.fillStyle = shade(this.color, -14);
    roundRect(ctx, this.x - 11, this.y - 2, 22, 18, 5); ctx.fill();
    ctx.fillStyle = '#d8dce8';
    ctx.fillRect(this.x - 4, this.y - 2, 8, 10);
    /* badge */
    star(ctx, this.x - 7, this.y + 4, 3.6, 1.6, 5, 0);
    ctx.fillStyle = '#ffd24a'; ctx.fill();
    /* head + cap */
    fillOrb(ctx, this.x, this.y - 12, 10, '#f0d0b0', { glossA: 0.25 });
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.ellipse(this.x, this.y - 17, 11, 6.5, 0, Math.PI, 0); ctx.fill();
    ctx.fillRect(this.x - 11, this.y - 17, 22, 3);
    fillCircle(ctx, this.x, this.y - 20, 2.4, '#ffd24a');
    /* eyes */
    fillCircle(ctx, this.x - 3.4 + n.x, this.y - 12 + n.y, 1.8, '#2a2230');
    fillCircle(ctx, this.x + 3.4 + n.x, this.y - 12 + n.y, 1.8, '#2a2230');
    /* pistol */
    ctx.save();
    ctx.translate(this.x + n.x * 13, this.y + n.y * 10 + 4);
    ctx.rotate(Math.atan2(n.y, n.x));
    ctx.fillStyle = '#2a2630';
    ctx.fillRect(0, -2.5, 13, 5);
    ctx.restore();
    if (this.muzzle > 0) {
      const mx = this.x + n.x * 28, my = this.y + n.y * 24 + 4;
      fillCircle(ctx, mx, my, 7, '#ffe8a0');
      Renderer.addLight(mx, my, 150, '#ffd27a', 0.9);
      Renderer.addGlow(mx, my, 26, '#ffe8a0', 1);
    }
    /* siren-blue tell so they pop out of the crowd */
    Renderer.addLight(this.x, this.y - 18, 90, '#5aa8ff', 0.5 + Math.sin(game.time * 9) * 0.2);
  }
}

/* ---- SWAT: shows up once you are properly famous --------------------- */
class Swat extends Police {
  constructor(x, y, f) {
    super(x, y, f);
    this.r = 18;
    this.maxHp = 26 + f * 3; this.hp = this.maxHp;
    this.speed = 96;
    this.name = 'Heavy Officer';
    this.color = '#232a3a';
    this.baseColor = '#232a3a';
    this.fireRate = 0.43;
    this.preferred = 150;
    this.knockResist = 0.7;
    this.facing = 0;
  }

  behave(dt, room, game) {
    const p = game.player;
    const n = normalizeTo(this.x, this.y, p.x, p.y);
    this.facing = lerpAngle(this.facing, Math.atan2(n.y, n.x), dt * 4);
    const d = dist(this.x, this.y, p.x, p.y);
    const want = d > this.preferred ? 1 : -0.4;
    this.vx = n.x * want * this.speed;
    this.vy = n.y * want * this.speed;

    if (this.muzzle > 0) this.muzzle -= dt;
    this.cd -= dt;
    if (this.cd <= 0 && d < 420) {
      this.cd = 1 / this.fireRate;
      this.muzzle = 0.09;
      const base = Math.atan2(n.y, n.x);
      for (let i = -1; i <= 1; i++) {
        const a = base + i * 0.17 + rand(-0.03, 0.03);
        room.projectiles.push(new Projectile(this.x + n.x * 18, this.y + n.y * 18,
          Math.cos(a) * 380, Math.sin(a) * 380,
          { r: 4.5, damage: 1, life: 1.4, color: '#ffd27a' }));
      }
      Particles.sparks(this.x + n.x * 22, this.y + n.y * 22, 5, '#ffd27a', 150);
    }
  }

  drawBody(ctx, game) {
    super.drawBody(ctx, game);
    /* heavier vest and a helmet, but nothing to hide behind */
    ctx.fillStyle = 'rgba(30,38,54,0.95)';
    roundRect(ctx, this.x - 13, this.y - 1, 26, 15, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(150,170,205,0.5)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, this.x - 13, this.y - 1, 26, 15, 5); ctx.stroke();
    ctx.fillStyle = 'rgba(190,210,245,0.35)';
    ctx.fillRect(this.x - 13, this.y + 4, 26, 2);
  }
}

/* ---- The shopkeeper, after you rob him -------------------------------- */
class AngryShopkeeper extends Enemy {
  constructor(x, y, f) {
    super(x, y, {
      r: 22, hp: 60 + f * 14, speed: 86, contactDamage: 2,
      color: '#6a5a4a', name: 'Shopkeeper', countsForClear: false, knockResist: 0.75
    });
    this.isShopkeeper = true;
    this.cd = 0.8;
    this.rage = 0;
  }

  behave(dt, room, game) {
    const p = game.player;
    const n = normalizeTo(this.x, this.y, p.x, p.y);
    this.rage += dt;
    this.vx = n.x * this.speed; this.vy = n.y * this.speed;
    this.cd -= dt;
    if (this.cd <= 0) {
      this.cd = rand(1.1, 1.7);
      const base = Math.atan2(n.y, n.x);
      for (let i = -2; i <= 2; i++) {
        const a = base + i * 0.2;
        room.projectiles.push(new Projectile(this.x, this.y, Math.cos(a) * 300, Math.sin(a) * 300,
          { r: 7, damage: 1, life: 2.2, color: '#f0c53c' }));
      }
      Particles.burst(this.x, this.y, 8, '#f0c53c', 150, 4, { glow: true });
    }
  }

  onDeath(game) {
    /* he was carrying the till */
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * 6.28;
      game.room.pickups.push(new Pickup(
        this.x + Math.cos(a) * rand(10, 40),
        this.y + Math.sin(a) * rand(10, 40), 'coin'));
    }
  }

  drawBody(ctx, game) {
    const sway = Math.sin(this.wobble * 1.4) * 3;
    /* big coat */
    ctx.fillStyle = shade(this.color, -18);
    roundRect(ctx, this.x - 20 + sway * 0.3, this.y - 6, 40, 30, 9); ctx.fill();
    /* head */
    fillOrb(ctx, this.x + sway * 0.5, this.y - 18, 15, '#e8c8a0');
    /* furious eyebrows */
    ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(this.x - 11 + sway * .5, this.y - 24); ctx.lineTo(this.x - 2 + sway * .5, this.y - 19);
    ctx.moveTo(this.x + 11 + sway * .5, this.y - 24); ctx.lineTo(this.x + 2 + sway * .5, this.y - 19);
    ctx.stroke();
    fillCircle(ctx, this.x - 6 + sway * .5, this.y - 15, 3, '#c01818');
    fillCircle(ctx, this.x + 6 + sway * .5, this.y - 15, 3, '#c01818');
    /* apron */
    ctx.fillStyle = '#c8b89a';
    roundRect(ctx, this.x - 11, this.y + 2, 22, 20, 4); ctx.fill();
    Renderer.addLight(this.x, this.y - 16, 110, '#ff6a4a', 0.45);
  }
}
