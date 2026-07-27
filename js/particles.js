/* =========================================================================
   particles.js -- tiny cosmetic particle system (splashes, death poofs).
   Purely visual; particles never interact with gameplay.
   ========================================================================= */

class Particle {
  constructor(x, y, vx, vy, r, life, color, gravity) {
    this.x = x; this.y = y;
    this.vx = vx; this.vy = vy;
    this.r = r;
    this.life = life;
    this.maxLife = life;
    this.color = color;
    this.gravity = gravity || 0;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vy += this.gravity * dt;
    this.vx *= (1 - 2.2 * dt);
    this.life -= dt;
  }

  draw(ctx) {
    const t = Math.max(0, this.life / this.maxLife);
    ctx.save();
    ctx.globalAlpha = t;
    fillCircle(ctx, this.x, this.y, this.r * (0.35 + t * 0.65), this.color);
    ctx.restore();
  }
}

const Particles = {
  list: [],

  clear: function () { this.list.length = 0; },

  burst: function (x, y, count, color, speed, size) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(speed * 0.3, speed);
      this.list.push(new Particle(
        x, y,
        Math.cos(a) * s, Math.sin(a) * s,
        rand(size * 0.5, size),
        rand(0.25, 0.55),
        color,
        260
      ));
    }
  },

  splash: function (x, y, color) { this.burst(x, y, 5, color || '#9fe4ff', 130, 4); },

  update: function (dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.update(dt);
      if (p.life <= 0) this.list.splice(i, 1);
    }
  },

  draw: function (ctx) {
    for (let i = 0; i < this.list.length; i++) this.list[i].draw(ctx);
  }
};
