/* =========================================================================
   hazards.js -- the stuff in the room that is trying to kill you without
   being alive: retracting spikes, fire pits, open pits, wall dart traps
   and the slime a Grub leaves behind.

   Hazards never block tears. Pits block anything walking but not anything
   flying, which is why rooms keep their own list of pit rectangles.
   ========================================================================= */

class Spikes {
  constructor(col, row) {
    this.col = col; this.row = row;
    this.x = (col + 0.5) * TILE; this.y = (row + 0.5) * TILE;
    this.phase = Math.random() * 3;
    this.kind = 'spike';
  }
  get out() { const t = this.phase % 3.4; return t > 2.0; }
  get warning() { const t = this.phase % 3.4; return t > 1.65 && t <= 2.0; }

  update(dt, room, game) {
    this.phase += dt;
    if (this.out) {
      const p = game.player;
      if (Math.abs(p.x - this.x) < TILE * 0.46 + p.r * 0.4 &&
          Math.abs(p.y - this.y) < TILE * 0.46 + p.r * 0.4) {
        if (p.takeDamage(1, this.x, this.y, game)) game.shake(6);
      }
    }
  }

  draw(ctx) {
    const x = this.col * TILE, y = this.row * TILE;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x + 6, y + 6, TILE - 12, TILE - 12);
    ctx.strokeStyle = this.warning ? 'rgba(255,170,80,0.9)' : 'rgba(120,110,120,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 6.5, y + 6.5, TILE - 13, TILE - 13);

    const t = this.phase % 3.4;
    const ext = this.out ? 1 : (this.warning ? (t - 1.65) / 0.35 * 0.25 : 0);
    if (ext <= 0.01) return;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const sx = x + 14 + i * 18, sy = y + 16 + j * 16;
        const h = 16 * ext;
        const g = ctx.createLinearGradient(sx, sy, sx, sy - h);
        g.addColorStop(0, '#5e5a66'); g.addColorStop(1, '#e8ecf4');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(sx - 4, sy); ctx.lineTo(sx, sy - h); ctx.lineTo(sx + 4, sy);
        ctx.closePath(); ctx.fill();
      }
    }
  }
}

class FirePit {
  constructor(col, row) {
    this.col = col; this.row = row;
    this.x = (col + 0.5) * TILE; this.y = (row + 0.5) * TILE;
    this.r = 20;
    this.t = Math.random() * 6;
    this.kind = 'fire';
    this.hp = 14;           // tears can put it out
  }

  update(dt, room, game) {
    this.t += dt;
    const p = game.player;
    if (dist2(p.x, p.y, this.x, this.y) < Math.pow(this.r + p.r * 0.7, 2)) {
      if (p.takeDamage(1, this.x, this.y, game)) game.shake(6);
    }
    if (Math.random() < dt * 22) {
      Particles.add({
        x: this.x + rand(-9, 9), y: this.y + rand(-4, 4),
        vx: rand(-12, 12), vy: rand(-70, -30),
        r: rand(2, 5), life: rand(0.3, 0.7),
        color: choice(['#ffd27a', '#ff9a3c', '#ff6a2a']),
        gravity: -40, glow: true
      });
    }
  }

  draw(ctx) {
    const x = this.col * TILE, y = this.row * TILE;
    ctx.fillStyle = '#17120f';
    ctx.beginPath(); ctx.ellipse(this.x, this.y + 6, 24, 13, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#3a2a20';
    for (let i = 0; i < 5; i++) {
      const a = i * 1.25;
      fillCircle(ctx, this.x + Math.cos(a) * 17, this.y + 6 + Math.sin(a) * 8, 5, '#43332a');
    }
    for (let i = 0; i < 3; i++) {
      const h = 22 + Math.sin(this.t * 7 + i * 2) * 9;
      const w = 9 - i * 2;
      ctx.fillStyle = ['#ff6a2a', '#ff9a3c', '#ffd87a'][i];
      ctx.beginPath();
      ctx.moveTo(this.x - w, this.y + 4);
      ctx.quadraticCurveTo(this.x + Math.sin(this.t * 5 + i) * 6, this.y - h, this.x + w, this.y + 4);
      ctx.closePath(); ctx.fill();
    }
    Renderer.addLight(this.x, this.y - 6, 230, '#ff8a2a', 0.95);
    Renderer.addGlow(this.x, this.y - 8, 46, '#ff9a3c', 0.7);
  }
}

class Pit {
  constructor(col, row) {
    this.col = col; this.row = row;
    this.x = (col + 0.5) * TILE; this.y = (row + 0.5) * TILE;
    this.kind = 'pit';
    this.blocks = true;
  }
  rect() { return rect(this.col * TILE + 4, this.row * TILE + 4, TILE - 8, TILE - 8); }
  update() { }

  /* A hole, not a black square: the near lip is lit, the far wall falls away
     into the dark, and the floor around it breaks off at the edge. */
  draw(ctx, game) {
    const x = this.x, y = this.y;
    const rw = TILE * 0.46, rh = TILE * 0.42;

    /* broken stone around the rim */
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, rw + 5, rh + 4, 0, 0, 6.283);
    ctx.fill();

    /* the shaft: darkest at the bottom, with a little bounce light up top */
    const g = ctx.createLinearGradient(0, y - rh, 0, y + rh);
    g.addColorStop(0, '#15111c');
    g.addColorStop(0.45, '#070509');
    g.addColorStop(1, '#000000');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rw, rh, 0, 0, 6.283);
    ctx.fill();

    /* the far wall of the shaft, catching a sliver of light */
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, y, rw, rh, 0, 0, 6.283);
    ctx.clip();
    const wall = ctx.createLinearGradient(0, y - rh, 0, y + rh * 0.2);
    wall.addColorStop(0, 'rgba(120,110,130,0.5)');
    wall.addColorStop(1, 'rgba(20,16,26,0)');
    ctx.fillStyle = wall;
    ctx.beginPath();
    ctx.ellipse(x, y - rh * 0.35, rw * 0.94, rh * 0.7, 0, 0, 6.283);
    ctx.fill();
    ctx.restore();

    /* the lip: bright on the near side, dark where the floor overhangs */
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(x, y, rw, rh, 0, 0, 6.283);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y + 1, rw, rh, 0, 0.5, Math.PI - 0.5);
    ctx.stroke();
  }
}

class DartTrap {
  /* Sits in a wall tile and fires across the room. */
  constructor(col, row, dir) {
    this.col = col; this.row = row; this.dir = dir;
    this.x = (col + 0.5) * TILE; this.y = (row + 0.5) * TILE;
    this.cd = rand(1.5, 3.5);
    this.kind = 'dart';
  }
  update(dt, room, game) {
    this.cd -= dt;
    if (this.cd <= 0) {
      this.cd = rand(2.6, 4.2);
      const d = DIRS[this.dir];
      room.projectiles.push(new Projectile(
        this.x + d.dx * 26, this.y + d.dy * 26,
        d.dx * 400, d.dy * 400,
        { r: 5, damage: 1, life: 3, color: '#d8d0c0' }));
      Particles.sparks(this.x + d.dx * 24, this.y + d.dy * 24, 3, '#d8d0c0', 90);
    }
  }
  draw(ctx) {
    const d = DIRS[this.dir];
    ctx.save();
    ctx.translate(this.x + d.dx * 20, this.y + d.dy * 20);
    ctx.fillStyle = '#2a2630';
    ctx.beginPath(); ctx.ellipse(0, 0, 9, 9, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = this.cd < 0.4 ? '#ff6a4a' : '#15121a';
    ctx.beginPath(); ctx.ellipse(0, 0, 5, 5, 0, 0, 6.3); ctx.fill();
    ctx.restore();
    if (this.cd < 0.4) Renderer.addGlow(this.x + d.dx * 20, this.y + d.dy * 20, 18, '#ff6a4a', 0.7);
  }
}

class SlimePool {
  constructor(x, y) {
    this.x = x; this.y = y;
    this.r = 20;
    this.life = 6;
    this.kind = 'slime';
    this.tick = 0;
  }
  update(dt, room, game) {
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
    this.tick -= dt;
    const p = game.player;
    if (dist2(p.x, p.y, this.x, this.y) < Math.pow(this.r + p.r * 0.5, 2)) {
      if (this.tick <= 0) {
        this.tick = 0.9;
        p.takeDamage(1, this.x, this.y, game);
      }
    }
  }
  draw(ctx) {
    const a = clamp(this.life / 6, 0, 1);
    ctx.save();
    ctx.globalAlpha = 0.5 * a;
    fillCircle(ctx, this.x, this.y, this.r, '#8fc23c');
    ctx.globalAlpha = 0.8 * a;
    strokeCircle(ctx, this.x, this.y, this.r, '#b8e85a', 2);
    ctx.restore();
    Renderer.addGlow(this.x, this.y, 30, '#8fc23c', 0.25 * a);
  }
}

const HAZARD_CLASSES = { spike: Spikes, fire: FirePit, pit: Pit };
