/* =========================================================================
   player.js -- the player character.

   Health is counted in *half hearts* (so 6 == 3 full hearts). Stats are
   plain numbers that passive items add to.
   ========================================================================= */

class Player {
  constructor() {
    this.x = ROOM_W / 2;
    this.y = ROOM_H / 2;
    this.r = 15;

    /* --- stats --- */
    this.maxHealth = 6;      // half hearts
    this.health = 6;
    this.speed = 215;        // px / second
    this.damage = 3.5;       // per tear
    this.fireRate = 2.3;     // tears / second
    this.shotSpeed = 460;    // px / second
    this.tearLife = 0.85;    // seconds (shotSpeed * tearLife == range in px)

    /* --- runtime --- */
    this.vx = 0;
    this.vy = 0;
    this.shootCd = 0;
    this.invuln = 0;         // seconds of invulnerability left
    this.facing = 2;         // DIRS index, for the head sprite
    this.headBob = 0;
    this.items = [];
    this.dead = false;
  }

  addItem(item) {
    this.items.push(item);
    item.apply(this);
  }

  heal(amount) {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  /* Returns true if the hit actually landed. */
  takeDamage(amount, fromX, fromY) {
    if (this.invuln > 0 || this.dead) return false;
    this.health -= amount;
    this.invuln = 1.1;
    if (fromX !== undefined) {
      const n = normalizeTo(fromX, fromY, this.x, this.y);
      this.vx += n.x * 260;
      this.vy += n.y * 260;
    }
    if (this.health <= 0) {
      this.health = 0;
      this.dead = true;
    }
    return true;
  }

  update(dt, room, game) {
    if (this.invuln > 0) this.invuln -= dt;
    if (this.shootCd > 0) this.shootCd -= dt;

    /* --- movement (accelerate toward the desired velocity) --- */
    const mv = Input.moveVector();
    const targetX = mv.x * this.speed;
    const targetY = mv.y * this.speed;
    const accel = (mv.x !== 0 || mv.y !== 0) ? 14 : 11;
    const t = Math.min(1, accel * dt);
    this.vx = lerp(this.vx, targetX, t);
    this.vy = lerp(this.vy, targetY, t);

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (Math.abs(this.vx) + Math.abs(this.vy) > 12) {
      this.headBob += dt * 11;
    }

    /* --- shooting --- */
    const sd = Input.shootDir();
    if (sd >= 0) {
      this.facing = sd;
      if (this.shootCd <= 0) {
        this.fire(sd, game);
        this.shootCd = 1 / Math.max(0.6, this.fireRate);
      }
    } else if (mv.x !== 0 || mv.y !== 0) {
      /* face the way we walk when not shooting */
      if (Math.abs(mv.x) > Math.abs(mv.y)) this.facing = mv.x > 0 ? 1 : 3;
      else this.facing = mv.y > 0 ? 2 : 0;
    }

    /* --- collision with walls / rocks ---
       Two passes: resolving against one solid can nudge us into another
       (concave corners), and a second pass settles that. */
    const solids = room.getSolids();
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < solids.length; i++) {
        const n = resolveCircleRect(this, solids[i]);
        if (n) {
          if (n.x !== 0) this.vx = 0;
          if (n.y !== 0) this.vy = 0;
        }
      }
    }
  }

  fire(dir, game) {
    const d = DIRS[dir];
    /* Tears inherit a little of the player's momentum, like in Isaac. */
    const vx = d.dx * this.shotSpeed + this.vx * 0.32;
    const vy = d.dy * this.shotSpeed + this.vy * 0.32;
    const p = new Projectile(this.x + d.dx * 14, this.y + d.dy * 10 - 6, vx, vy, {
      r: clamp(5 + this.damage * 0.6, 5.5, 12),
      damage: this.damage,
      life: this.tearLife,
      friendly: true,
      color: '#a8e8ff'
    });
    game.room.projectiles.push(p);
  }

  draw(ctx) {
    /* blink while invulnerable */
    if (this.invuln > 0 && Math.floor(this.invuln * 14) % 2 === 0) return;

    const bob = Math.sin(this.headBob) * 2.2;
    const squash = 1 + Math.sin(this.headBob * 2) * 0.04;

    /* shadow */
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + 16, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    /* body */
    ctx.fillStyle = '#f2d5b8';
    roundRect(ctx, this.x - 10, this.y + 1, 20, 15 * squash, 6);
    ctx.fill();
    ctx.fillStyle = '#d9b492';
    ctx.fillRect(this.x - 10, this.y + 12, 20, 4);

    /* head */
    const hy = this.y - 9 + bob;
    fillCircle(ctx, this.x, hy, 14, '#ffe3c4');
    strokeCircle(ctx, this.x, hy, 14, 'rgba(0,0,0,0.35)', 2);

    /* eyes -- offset toward the facing direction */
    const d = DIRS[this.facing];
    const ex = d.dx * 3.2, ey = d.dy * 2.6;
    if (this.facing === 0) {
      /* looking away: just the back of the head */
      fillCircle(ctx, this.x, hy - 2, 11, '#f6d6b4');
    } else {
      fillCircle(ctx, this.x - 4.6 + ex, hy + ey, 3.1, '#2b2230');
      fillCircle(ctx, this.x + 4.6 + ex, hy + ey, 3.1, '#2b2230');
    }
  }
}
