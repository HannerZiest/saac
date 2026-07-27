/* =========================================================================
   projectile.js -- tears (player) and enemy shots.

   A projectile is a circle that travels in a straight line, dies on walls
   and rocks, and is removed after its lifetime expires. Hit detection
   against actors is done by the game loop so that all combat resolution
   lives in one place.
   ========================================================================= */

class Projectile {
  constructor(x, y, vx, vy, opts) {
    const o = opts || {};
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.r = o.r || 7;
    this.damage = o.damage !== undefined ? o.damage : 1;
    this.life = o.life !== undefined ? o.life : 0.8;
    this.friendly = !!o.friendly;      // true = fired by the player
    this.color = o.color || (o.friendly ? '#9fe4ff' : '#c86bff');
    this.dead = false;
    this.age = 0;
  }

  update(dt, room) {
    this.age += dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }

    /* Walls and rocks. */
    const solids = room.getSolids();
    for (let i = 0; i < solids.length; i++) {
      if (circleHitsRect(this.x, this.y, this.r * 0.7, solids[i])) { this.dead = true; return; }
    }

    /* Safety net: never let a projectile escape the room. */
    if (this.x < -20 || this.x > ROOM_W + 20 || this.y < -20 || this.y > ROOM_H + 20) {
      this.dead = true;
    }
  }

  draw(ctx) {
    const r = this.r;
    ctx.save();
    ctx.globalAlpha = Math.min(1, this.life * 5);
    fillCircle(ctx, this.x, this.y, r, this.color);
    fillCircle(ctx, this.x - r * 0.28, this.y - r * 0.3, r * 0.34, 'rgba(255,255,255,0.75)');
    strokeCircle(ctx, this.x, this.y, r, 'rgba(0,0,0,0.35)', 1.5);
    ctx.restore();
  }
}
