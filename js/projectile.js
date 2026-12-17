/* =========================================================================
   projectile.js -- tears, enemy shots, lobbed shells, beams and bombs.

   A tear carries a copy of the player's effect flags (`fx`), which is how
   items like homing / piercing / explosive / freezing tears work without
   every item needing its own projectile class.
   ========================================================================= */

class Projectile {
  constructor(x, y, vx, vy, opts) {
    const o = opts || {};
    this.x = x; this.y = y;
    this.vx = vx; this.vy = vy;
    this.r = o.r || 7;
    this.damage = o.damage !== undefined ? o.damage : 1;
    this.life = o.life !== undefined ? o.life : 0.8;
    this.friendly = !!o.friendly;
    this.color = o.color || (o.friendly ? '#9fe4ff' : '#c86bff');
    this.fx = o.fx || null;
    this.dead = false;
    this.age = 0;
    this.hits = null;                       // set of enemies already hit (piercing)
    this.bounces = this.fx ? (this.fx.bounce || 0) : 0;
    this.trail = [];
    this.wobble = Math.random() * 6.28;
  }

  get homing() { return this.fx ? this.fx.homing : 0; }

  update(dt, room, game) {
    this.age += dt;
    this.life -= dt;
    if (this.life <= 0) { this.die(game); return; }

    /* ---- homing ---- */
    if (this.homing > 0 && this.friendly) {
      const t = this.findTarget(room);
      if (t) {
        const n = normalizeTo(this.x, this.y, t.x, t.y);
        const speed = Math.hypot(this.vx, this.vy) || 1;
        const steer = clamp(this.homing * 9 * dt, 0, 0.6);
        this.vx = lerp(this.vx, n.x * speed, steer);
        this.vy = lerp(this.vy, n.y * speed, steer);
      }
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    /* trail for the fast / fancy tears */
    if (this.fx && (this.fx.homing || this.fx.explosive || this.fx.chain)) {
      this.trail.push({ x: this.x, y: this.y });
      if (this.trail.length > 7) this.trail.shift();
    }

    /* ---- solids ---- */
    const spectral = this.fx && this.fx.spectral;
    if (!spectral) {
      const solids = room.getSolids();
      for (let i = 0; i < solids.length; i++) {
        if (circleHitsRect(this.x, this.y, this.r * 0.7, solids[i])) {
          if (this.bounces > 0) {
            this.bounces--;
            this.reflectFrom(solids[i]);
            Particles.sparks(this.x, this.y, 3, this.color, 110);
            return;
          }
          this.die(game);
          return;
        }
      }
    }

    if (this.x < -40 || this.x > ROOM_W + 40 || this.y < -40 || this.y > ROOM_H + 40) {
      this.dead = true;
    }
  }

  findTarget(room) {
    let best = null, bestD = 330 * 330;
    for (let i = 0; i < room.enemies.length; i++) {
      const e = room.enemies[i];
      if (e.spawnT > 0 || e.isInnocent) continue;
      const d = dist2(this.x, this.y, e.x, e.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  reflectFrom(R) {
    /* Reflect off whichever face we came through. */
    const cx = R.x + R.w / 2, cy = R.y + R.h / 2;
    const dx = (this.x - cx) / (R.w / 2 + this.r);
    const dy = (this.y - cy) / (R.h / 2 + this.r);
    if (Math.abs(dx) > Math.abs(dy)) {
      this.vx = Math.abs(this.vx) * Math.sign(dx);
      this.x += Math.sign(dx) * 4;
    } else {
      this.vy = Math.abs(this.vy) * Math.sign(dy);
      this.y += Math.sign(dy) * 4;
    }
  }

  /* Called when the projectile stops existing for any reason. */
  die(game, hitEnemy) {
    if (this.dead) return;
    this.dead = true;
    if (!this.fx) return;

    if (this.fx.explosive && game) {
      game.explode(this.x, this.y, 74, this.damage * 1.6, true, { color: '#ff9a3c', small: true });
    }
    if (this.fx.split && game && !this._isSplit) {
      const n = normalizeTo(0, 0, this.vx, this.vy);
      for (let s = -1; s <= 1; s += 2) {
        const p = new Projectile(this.x, this.y, -n.y * 280 * s + n.x * 60, n.x * 280 * s + n.y * 60, {
          r: this.r * 0.7, damage: this.damage * 0.55, life: 0.4,
          friendly: this.friendly, color: this.color,
          fx: Object.assign({}, this.fx, { split: 0, explosive: 0 })
        });
        p._isSplit = true;
        game.room.projectiles.push(p);
      }
    }
  }

  draw(ctx) {
    const r = this.r;
    const a = Math.min(1, this.life * 5);

    for (let i = 0; i < this.trail.length; i++) {
      const t = this.trail[i];
      ctx.globalAlpha = a * (i / this.trail.length) * 0.4;
      fillCircle(ctx, t.x, t.y, r * (i / this.trail.length) * 0.8, this.color);
    }
    ctx.globalAlpha = a;

    fillOrb(ctx, this.x, this.y, r, this.color, { gloss: true, rimWidth: 1.5 });

    /* effect tells so you can see what your tears do */
    if (this.fx) {
      if (this.fx.freeze) strokeCircle(ctx, this.x, this.y, r + 2.5, 'rgba(160,230,255,0.75)', 1.6);
      if (this.fx.poison) fillCircle(ctx, this.x + Math.sin(this.wobble + this.age * 9) * 2, this.y, r * 0.42, '#9ade3c');
      if (this.fx.explosive) strokeCircle(ctx, this.x, this.y, r + 1.5, 'rgba(255,140,50,0.8)', 2);
      if (this.fx.chain) {
        ctx.strokeStyle = 'rgba(180,230,255,0.9)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a2 = this.age * 18 + i * 2.1;
          ctx.moveTo(this.x, this.y);
          ctx.lineTo(this.x + Math.cos(a2) * (r + 5), this.y + Math.sin(a2) * (r + 5));
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    if (Renderer.quality === 'high') {
      Renderer.addGlow(this.x, this.y, r * 5, this.color, 0.5 * a);
      Renderer.addLight(this.x, this.y, r * 7, this.color, 0.42);
    }
  }
}

/* ---- Lobbed shell: arcs over walls, lands, detonates ------------------- */
class Shell {
  constructor(x, y, tx, ty, opts) {
    const o = opts || {};
    this.x = x; this.y = y;
    this.sx = x; this.sy = y;
    this.tx = tx; this.ty = ty;
    this.t = 0;
    this.flight = o.flight || 1.1;
    this.damage = o.damage || 1;
    this.radius = o.radius || 62;
    this.color = o.color || '#c08a3c';
    this.friendly = !!o.friendly;
    this.dead = false;
    this.z = 0;
  }

  update(dt, room, game) {
    this.t += dt / this.flight;
    if (this.t >= 1) {
      this.dead = true;
      game.explode(this.tx, this.ty, this.radius, this.damage, this.friendly,
        { color: this.color });
      return;
    }
    this.x = lerp(this.sx, this.tx, this.t);
    this.y = lerp(this.sy, this.ty, this.t);
    this.z = Math.sin(this.t * Math.PI) * 120;
  }

  draw(ctx) {
    /* target marker */
    const k = this.t;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,90,60,' + (0.3 + k * 0.5) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.tx, this.ty, this.radius * (1 - k * 0.55), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,90,60,' + (0.08 + k * 0.16) + ')';
    ctx.fill();
    ctx.restore();

    dropShadow(ctx, this.x, this.y, 9 - this.z * 0.02, 5 - this.z * 0.012, 0.3);
    fillOrb(ctx, this.x, this.y - this.z, 10, this.color);
    Renderer.addLight(this.x, this.y - this.z, 70, this.color, 0.35);
  }
}

/* ---- Beam: a swept laser that damages everything along its length ------ */
class Beam {
  constructor(x, y, angle, opts) {
    const o = opts || {};
    this.x = x; this.y = y;
    this.angle = angle;
    this.len = o.len || 900;
    this.width = o.width || 16;
    this.damage = o.damage || 2;
    this.friendly = !!o.friendly;
    this.color = o.color || (o.friendly ? '#b7f0ff' : '#ff5a6e');
    this.charge = o.charge === undefined ? 0.5 : o.charge;
    this.life = o.life === undefined ? 0.45 : o.life;
    this.spin = o.spin || 0;
    this.t = 0;
    this.dead = false;
    this.hitCooldown = {};
  }

  get firing() { return this.t >= this.charge; }

  update(dt) {
    this.t += dt;
    this.angle += this.spin * dt;
    if (this.t > this.charge + this.life) this.dead = true;
  }

  /* Distance from a point to the beam segment, for hit tests. */
  hits(body) {
    if (!this.firing) return false;
    const dx = Math.cos(this.angle), dy = Math.sin(this.angle);
    const px = body.x - this.x, py = body.y - this.y;
    const t = clamp(px * dx + py * dy, 0, this.len);
    const cx = this.x + dx * t, cy = this.y + dy * t;
    return dist2(cx, cy, body.x, body.y) < Math.pow(this.width * 0.5 + body.r, 2);
  }

  draw(ctx) {
    const dx = Math.cos(this.angle), dy = Math.sin(this.angle);
    ctx.save();
    if (!this.firing) {
      /* charge-up sight line */
      const k = this.t / this.charge;
      ctx.strokeStyle = rgba(this.color, 0.25 + k * 0.4);
      ctx.lineWidth = 1 + k * 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(this.x, this.y);
      ctx.lineTo(this.x + dx * this.len, this.y + dy * this.len);
      ctx.stroke();
      ctx.setLineDash([]);
      fillCircle(ctx, this.x, this.y, 5 + k * 9, rgba(this.color, 0.5));
      Renderer.addLight(this.x, this.y, 90 * k, this.color, 0.6);
    } else {
      const k = 1 - (this.t - this.charge) / this.life;
      const w = this.width * (0.5 + k * 0.5);
      const g = ctx.createLinearGradient(this.x, this.y, this.x + dx * this.len, this.y + dy * this.len);
      g.addColorStop(0, rgba(this.color, 0.95));
      g.addColorStop(1, rgba(this.color, 0.35));
      ctx.strokeStyle = g;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(this.x, this.y);
      ctx.lineTo(this.x + dx * this.len, this.y + dy * this.len);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = w * 0.34;
      ctx.stroke();

      for (let i = 0; i < 6; i++) {
        const d = (i / 6) * this.len;
        Renderer.addGlow(this.x + dx * d, this.y + dy * d, w * 3.5, this.color, 0.55 * k);
        if (i % 2 === 0) Renderer.addLight(this.x + dx * d, this.y + dy * d, 120, this.color, 0.5 * k);
      }
    }
    ctx.restore();
  }
}

/* ---- Bomb: player-dropped, blows up rocks, enemies and secret walls ---- */
class Bomb {
  constructor(x, y, opts) {
    const o = opts || {};
    this.x = x; this.y = y;
    this.r = 13;
    this.fuse = o.fuse || 1.6;
    this.damage = o.damage || 40;
    this.radius = o.radius || 96;
    this.friendly = o.friendly !== false;
    this.dead = false;
    this.vx = o.vx || 0;
    this.vy = o.vy || 0;
  }

  update(dt, room, game) {
    this.fuse -= dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vx *= Math.max(0, 1 - 6 * dt);
    this.vy *= Math.max(0, 1 - 6 * dt);
    const solids = room.getSolids();
    for (let i = 0; i < solids.length; i++) resolveCircleRect(this, solids[i]);

    if (this.fuse <= 0) {
      this.dead = true;
      game.explode(this.x, this.y, this.radius, this.damage, this.friendly,
        { color: '#ffb03c', bomb: true });
    }
  }

  draw(ctx) {
    const blink = this.fuse < 0.6 ? (Math.floor(this.fuse * 14) % 2 === 0) : (Math.floor(this.fuse * 5) % 2 === 0);
    dropShadow(ctx, this.x, this.y + 11, 12, 5, 0.34);
    fillOrb(ctx, this.x, this.y, this.r, blink ? '#f2e4e4' : '#2d2a35');
    /* fuse */
    ctx.strokeStyle = '#b6a98f';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(this.x + 4, this.y - this.r + 2);
    ctx.quadraticCurveTo(this.x + 12, this.y - this.r - 8, this.x + 7, this.y - this.r - 13);
    ctx.stroke();
    const fx = this.x + 7, fy = this.y - this.r - 13;
    fillCircle(ctx, fx, fy, 3 + Math.random() * 2, '#ffd27a');
    Particles.sparks(fx, fy, 1, '#ffd27a', 60);
    Renderer.addLight(fx, fy, 120, '#ffb03c', 0.7);
    Renderer.addGlow(fx, fy, 22, '#ffd27a', 0.8);
  }
}
