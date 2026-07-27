/* =========================================================================
   boss.js -- the floor boss: THE GUTBAG.

   A big sack of meat that cycles through three attacks:
     1. STOMP   -- lumbers at the player, then slams the ground (shockwave
                   ring of shots).
     2. SPRAY   -- three rotating radial bursts of blood shots.
     3. SPAWN   -- vomits up a couple of flies to harass you.
   Below half health it enrages: faster, and every attack gets an extra
   round.
   ========================================================================= */

class Boss extends Enemy {
  constructor(x, y, floor) {
    super(x, y, {
      r: 46,
      hp: 95 + (floor - 1) * 45,
      speed: 62 + (floor - 1) * 4,
      contactDamage: 2,
      name: 'THE GUTBAG',
      color: '#b53a48'
    });
    this.isBoss = true;
    this.floor = floor;
    this.spawnT = 1.0;              // dramatic entrance
    this.state = 'idle';
    this.timer = 1.4;
    this.rounds = 0;
    this.angleOffset = 0;
    this.dirX = 0;
    this.dirY = 0;
    this.enraged = false;
    this.jiggle = 0;
  }

  hurt(damage, dirX, dirY) {
    /* Heavy: barely flinches. */
    this.hp -= damage;
    this.hitFlash = 0.1;
    this.knockX += (dirX || 0) * 26;
    this.knockY += (dirY || 0) * 26;
    if (!this.enraged && this.hp <= this.maxHp * 0.5) {
      this.enraged = true;
      this.speed *= 1.35;
      Particles.burst(this.x, this.y, 30, '#ff6070', 260, 7);
    }
    if (this.hp <= 0) this.dead = true;
  }

  chooseAttack() {
    const roll = Math.random();
    if (roll < 0.4) { this.state = 'stomp-approach'; this.timer = 1.5; }
    else if (roll < 0.78) { this.state = 'spray'; this.timer = 0.45; this.rounds = this.enraged ? 4 : 3; }
    else { this.state = 'spawn'; this.timer = 0.6; this.rounds = this.enraged ? 3 : 2; }
  }

  behave(dt, room, game) {
    const p = game.player;
    this.timer -= dt;
    this.jiggle += dt * 4;

    switch (this.state) {
      case 'idle': {
        /* drift lazily toward the player between attacks */
        const n = normalizeTo(this.x, this.y, p.x, p.y);
        this.vx = n.x * this.speed * 0.45;
        this.vy = n.y * this.speed * 0.45;
        if (this.timer <= 0) this.chooseAttack();
        break;
      }

      case 'stomp-approach': {
        const n = normalizeTo(this.x, this.y, p.x, p.y);
        this.vx = n.x * this.speed * 1.7;
        this.vy = n.y * this.speed * 1.7;
        if (this.timer <= 0) { this.state = 'stomp-rise'; this.timer = 0.4; }
        break;
      }

      case 'stomp-rise': {
        this.vx = this.vy = 0;
        if (this.timer <= 0) {
          this.state = 'stomp-land';
          this.timer = 0.35;
          this.slam(game);
        }
        break;
      }

      case 'stomp-land': {
        this.vx = this.vy = 0;
        if (this.timer <= 0) { this.state = 'idle'; this.timer = rand(0.8, 1.4); }
        break;
      }

      case 'spray': {
        this.vx *= 0.8; this.vy *= 0.8;
        if (this.timer <= 0) {
          this.burstRing(game, this.enraged ? 12 : 9, this.angleOffset);
          this.angleOffset += 0.28;
          this.rounds--;
          this.timer = 0.42;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = rand(1.0, 1.5); }
        }
        break;
      }

      case 'spawn': {
        this.vx *= 0.85; this.vy *= 0.85;
        if (this.timer <= 0) {
          const a = Math.random() * Math.PI * 2;
          const fx = clamp(this.x + Math.cos(a) * 70, TILE + 24, ROOM_W - TILE - 24);
          const fy = clamp(this.y + Math.sin(a) * 70, TILE + 24, ROOM_H - TILE - 24);
          room.enemies.push(makeEnemy('fly', fx, fy, this.floor));
          Particles.burst(fx, fy, 10, '#7a3a44', 170, 4);
          this.rounds--;
          this.timer = 0.45;
          if (this.rounds <= 0) { this.state = 'idle'; this.timer = rand(0.9, 1.4); }
        }
        break;
      }
    }
  }

  slam(game) {
    game.shake(14);
    Particles.burst(this.x, this.y + 20, 26, '#7a3a44', 260, 6);
    const count = this.enraged ? 14 : 10;
    this.burstRing(game, count, Math.random() * Math.PI);
  }

  burstRing(game, count, offset) {
    const sp = 205;
    for (let i = 0; i < count; i++) {
      const a = offset + (i / count) * Math.PI * 2;
      game.room.projectiles.push(new Projectile(
        this.x + Math.cos(a) * this.r * 0.6,
        this.y + Math.sin(a) * this.r * 0.6,
        Math.cos(a) * sp, Math.sin(a) * sp,
        { r: 9, damage: 1, life: 3.2, friendly: false, color: '#ff5c6e' }
      ));
    }
  }

  draw(ctx, game) {
    const rising = this.spawnT > 0 ? clamp(1 - this.spawnT / 1.0, 0.1, 1) : 1;
    const puff = this.state === 'stomp-rise' ? 1.18 : (this.state === 'stomp-land' ? 0.86 : 1);
    const r = this.r * (1 + Math.sin(this.jiggle) * 0.035) * puff * rising;

    ctx.save();

    /* shadow */
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + this.r * 0.8, r * 0.9, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    /* body */
    const body = this.enraged ? '#c8323f' : this.color;
    fillCircle(ctx, this.x, this.y, r, body);
    fillCircle(ctx, this.x, this.y + r * 0.22, r * 0.86, this.enraged ? '#a3242f' : '#98303c');

    /* lumps */
    fillCircle(ctx, this.x - r * 0.55, this.y - r * 0.35, r * 0.24, 'rgba(255,255,255,0.08)');
    fillCircle(ctx, this.x + r * 0.5, this.y + r * 0.2, r * 0.18, 'rgba(0,0,0,0.12)');

    /* eyes */
    const n = normalizeTo(this.x, this.y, game.player.x, game.player.y);
    fillCircle(ctx, this.x - r * 0.34, this.y - r * 0.22, r * 0.17, '#f6efe6');
    fillCircle(ctx, this.x + r * 0.34, this.y - r * 0.22, r * 0.17, '#f6efe6');
    fillCircle(ctx, this.x - r * 0.34 + n.x * 5, this.y - r * 0.22 + n.y * 5, r * 0.085, '#1a1018');
    fillCircle(ctx, this.x + r * 0.34 + n.x * 5, this.y - r * 0.22 + n.y * 5, r * 0.085, '#1a1018');

    /* mouth -- opens when attacking */
    const open = (this.state === 'spray' || this.state === 'spawn' || this.state === 'stomp-rise') ? 1.5 : 1;
    ctx.fillStyle = '#360a11';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + r * 0.42, r * 0.32, r * 0.2 * open, 0, 0, Math.PI * 2);
    ctx.fill();

    /* teeth */
    ctx.fillStyle = '#f2e6d8';
    for (let i = -1; i <= 1; i++) {
      ctx.fillRect(this.x + i * r * 0.18 - r * 0.045, this.y + r * 0.42 - r * 0.2 * open, r * 0.09, r * 0.11);
    }

    if (this.hitFlash > 0) {
      ctx.globalAlpha = 0.6;
      fillCircle(ctx, this.x, this.y, r, '#ffffff');
    }
    ctx.restore();
  }
}
