/* =========================================================================
   particles.js -- the gore, sparks, smoke and ambient motes.

   Purely cosmetic: nothing in here touches gameplay. Particles can opt
   into the bloom pass with `glow`, which is what makes sparks and embers
   read as actually hot.
   ========================================================================= */

class Particle {
  constructor(o) {
    this.x = o.x; this.y = o.y;
    this.vx = o.vx || 0; this.vy = o.vy || 0;
    this.r = o.r || 3;
    this.life = o.life || 0.5;
    this.maxLife = this.life;
    this.color = o.color || '#fff';
    this.gravity = o.gravity || 0;
    this.drag = o.drag === undefined ? 2.2 : o.drag;
    this.kind = o.kind || 'dot';
    this.glow = !!o.glow;
    this.grow = o.grow || 0;
    this.rot = o.rot || 0;
    this.spin = o.spin || 0;
    this.fade = o.fade === undefined ? 1 : o.fade;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vy += this.gravity * dt;
    const d = Math.max(0, 1 - this.drag * dt);
    this.vx *= d; this.vy *= d;
    this.r += this.grow * dt;
    this.rot += this.spin * dt;
    this.life -= dt;
  }

  draw(ctx) {
    const t = Math.max(0, this.life / this.maxLife);
    const a = Math.min(1, t * this.fade + (1 - this.fade));
    ctx.save();
    ctx.globalAlpha = a;

    switch (this.kind) {
      case 'spark': {
        const len = Math.min(18, Math.hypot(this.vx, this.vy) * 0.035);
        const n = normalizeTo(0, 0, this.vx, this.vy);
        ctx.strokeStyle = this.color;
        ctx.lineWidth = Math.max(1, this.r * t);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(this.x, this.y);
        ctx.lineTo(this.x - n.x * len, this.y - n.y * len);
        ctx.stroke();
        break;
      }
      case 'smoke':
        ctx.globalAlpha = a * 0.5;
        fillCircle(ctx, this.x, this.y, this.r, this.color);
        break;
      case 'gib':
        ctx.translate(this.x, this.y);
        ctx.rotate(this.rot);
        ctx.fillStyle = this.color;
        roundRect(ctx, -this.r, -this.r * 0.7, this.r * 2, this.r * 1.4, this.r * 0.5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
        break;
      case 'ring':
        ctx.strokeStyle = this.color;
        ctx.lineWidth = Math.max(1, 7 * t);
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
        ctx.stroke();
        break;
      default:
        fillCircle(ctx, this.x, this.y, this.r * (0.4 + t * 0.6), this.color);
    }
    ctx.restore();

    if (this.glow && Renderer.quality === 'high') {
      Renderer.addGlow(this.x, this.y, Math.max(8, this.r * 4), this.color, a * 0.7);
    }
  }
}

const Particles = {
  list: [],

  clear: function () { this.list.length = 0; },

  add: function (o) {
    if (this.list.length > 900) return;   // hard ceiling, just in case
    this.list.push(new Particle(o));
  },

  burst: function (x, y, count, color, speed, size, opts) {
    const o = opts || {};
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(speed * 0.3, speed);
      this.add({
        x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        r: rand(size * 0.5, size),
        life: rand(0.25, 0.6),
        color: color,
        gravity: o.gravity === undefined ? 240 : o.gravity,
        glow: o.glow, kind: o.kind
      });
    }
  },

  /* Hot, fast, glowing streaks. */
  sparks: function (x, y, count, color, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(speed * 0.4, speed * 1.3);
      this.add({
        x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        r: rand(1.4, 2.8),
        life: rand(0.18, 0.44),
        color: color || '#ffd27a',
        gravity: 320, drag: 1.4,
        kind: 'spark', glow: true
      });
    }
  },

  smoke: function (x, y, count, color) {
    for (let i = 0; i < count; i++) {
      this.add({
        x: x + rand(-6, 6), y: y + rand(-6, 6),
        vx: rand(-24, 24), vy: rand(-46, -14),
        r: rand(5, 11),
        life: rand(0.5, 1.1),
        color: color || '#6b6472',
        gravity: -14, drag: 1.1, grow: 22,
        kind: 'smoke'
      });
    }
  },

  gibs: function (x, y, count, color) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(60, 230);
      this.add({
        x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60,
        r: rand(2.5, 5.5),
        life: rand(0.4, 0.9),
        color: color,
        gravity: 520, drag: 0.8,
        kind: 'gib', rot: Math.random() * 6.28, spin: rand(-12, 12)
      });
    }
  },

  ring: function (x, y, r0, r1, color, life, glow) {
    this.add({
      x: x, y: y, r: r0,
      grow: (r1 - r0) / (life || 0.35),
      life: life || 0.35,
      color: color, kind: 'ring', drag: 0,
      glow: glow !== false
    });
  },

  splash: function (x, y, color) {
    this.burst(x, y, 5, color || '#9fe4ff', 130, 4, { glow: true });
  },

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

/* ---- Ambient motes ------------------------------------------------------
   Slow drifting dust / spores / embers, owned by the theme. These live in
   their own list so a room change doesn't pop them all out of existence. */
const Motes = {
  list: [],
  acc: 0,

  reset: function () { this.list.length = 0; },

  update: function (dt, theme) {
    const m = theme.mote;
    this.acc += dt * m.rate * 6;
    while (this.acc > 1) {
      this.acc -= 1;
      this.list.push({
        x: rand(TILE, ROOM_W - TILE),
        y: rand(TILE, ROOM_H - TILE),
        vx: rand(-m.drift, m.drift),
        vy: m.rise + rand(-6, 6),
        r: rand(m.size * 0.5, m.size),
        life: rand(2.2, 5.0),
        max: 5.0,
        ph: Math.random() * 6.28
      });
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      p.x += (p.vx + Math.sin(p.ph + p.life * 2) * 6) * dt;
      p.y += p.vy * dt;
      if (p.life <= 0 || p.y < 0 || p.y > ROOM_H) this.list.splice(i, 1);
    }
  },

  draw: function (ctx, theme) {
    const c = theme.mote.color;
    ctx.save();
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      ctx.globalAlpha = Math.min(0.5, p.life * 0.25);
      fillCircle(ctx, p.x, p.y, p.r, c);
    }
    ctx.restore();
  }
};
