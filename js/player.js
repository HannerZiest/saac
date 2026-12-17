/* =========================================================================
   player.js -- the player character.

   Health is in half hearts (6 == 3 hearts). Everything an item can touch
   lives on this object: plain stats, the `fx` flags tears copy, counters
   like coins and bombs, and the list of familiars orbiting you.
   ========================================================================= */

class Player {
  constructor(character) {
    this.x = ROOM_W / 2;
    this.y = ROOM_H / 2;
    this.r = 15;

    /* --- core stats --- */
    this.maxHealth = 6;
    this.health = 6;
    this.speed = 215;
    this.damage = 4;
    this.fireRate = 2.45;
    this.shotSpeed = 460;
    this.tearLife = 0.85;
    this.tearSize = 1;
    this.shots = 1;

    /* --- tear effects, copied onto every tear fired --- */
    this.fx = {
      homing: 0, pierce: 0, spectral: 0, explosive: 0, bounce: 0,
      poison: 0, freeze: 0, chain: 0, split: 0, knock: 1
    };

    /* --- consumables and meta --- */
    this.soulHearts = 0;
    this.coins = 0;
    this.bombs = 1;
    this.bombPower = 1;
    this.coinLuck = 0;
    this.luck = 0;
    this.heatResist = 0;       // reduces wanted-level gain
    this.lifesteal = 0;
    this.revive = 0;
    this.shieldMax = 0;
    this.shield = 0;
    this.aura = 0;             // burning aura around the player
    this.tearAura = 0;         // damaging aura around each tear
    this.brimstone = 0;        // every 5th shot becomes a beam
    this.slowAura = 0;         // slows every enemy in the room
    this.magnet = 0;
    this.familiars = [];
    this.hasMap = false;

    /* --- runtime --- */
    this.vx = 0; this.vy = 0;
    this.shootCd = 0;
    this.shotCount = 0;
    this.invuln = 0;
    this.facing = 2;
    this.headBob = 0;
    this.items = [];
    this.dead = false;
    this.hurtFlash = 0;

    /* --- who this run is --- */
    this.findsSecrets = false;
    this.character = character || CHARACTERS[0];
    this.character.apply(this);
    this.health = Math.min(this.health, this.maxHealth);
  }

  addItem(item, game) {
    this.items.push(item);
    item.apply(this, game);
    this.health = Math.min(this.health, this.maxHealth);
    if (this.maxHealth < 2) this.maxHealth = 2;
  }

  hasItem(id) {
    return this.items.some(function (i) { return i.id === id; });
  }

  heal(amount) { this.health = Math.min(this.maxHealth, this.health + amount); }

  /* Soul hearts sit on top of your red ones: they soak damage first, they
     are not capped by max health, and nothing refills them but more souls. */
  addSoul(amount) { this.soulHearts = Math.min(SOUL_MAX, this.soulHearts + amount); }

  addCoins(n) { this.coins = Math.min(99, this.coins + n); }

  takeDamage(amount, fromX, fromY, game) {
    if (this.invuln > 0 || this.dead) return false;

    if (this.shield > 0) {
      this.shield--;
      this.invuln = 0.9;
      if (game) {
        game.shake(7);
        Particles.ring(this.x, this.y, 18, 52, '#ffe9a0', 0.4);
        Particles.sparks(this.x, this.y, 12, '#ffe9a0', 180);
      }
      return false;
    }

    /* soul hearts take the hit before your own health does */
    if (this.soulHearts > 0) {
      const soaked = Math.min(this.soulHearts, amount);
      this.soulHearts -= soaked;
      amount -= soaked;
      if (game) Particles.burst(this.x, this.y, 10, '#8fb8ff', 190, 5, { glow: true });
    }
    if (amount <= 0) {
      this.invuln = 1.25;
      this.hurtFlash = 0.35;
      return true;
    }

    this.health -= amount;
    this.invuln = 1.25;
    this.hurtFlash = 0.35;
    Music.sting('hurt');
    if (fromX !== undefined) {
      const n = normalizeTo(fromX, fromY, this.x, this.y);
      this.vx += n.x * 260;
      this.vy += n.y * 260;
    }
    if (this.health <= 0) {
      if (this.revive > 0) {
        this.revive--;
        this.health = this.maxHealth;
        this.invuln = 2.4;
        if (game) {
          game.shake(16);
          game.showToast('SECOND BREATH', 'you get back up');
          Particles.ring(this.x, this.y, 10, 150, '#cfe8ff', 0.7);
        }
      } else {
        this.health = 0;
        this.dead = true;
      }
    }
    return true;
  }

  /* Called when entering a room. */
  onRoomEnter() {
    this.shield = this.shieldMax;
  }

  update(dt, room, game) {
    if (this.invuln > 0) this.invuln -= dt;
    if (this.shootCd > 0) this.shootCd -= dt;
    if (this.hurtFlash > 0) this.hurtFlash -= dt;

    /* --- movement --- */
    const mv = Input.moveVector();
    const t = Math.min(1, ((mv.x || mv.y) ? 14 : 11) * dt);
    this.vx = lerp(this.vx, mv.x * this.speed, t);
    this.vy = lerp(this.vy, mv.y * this.speed, t);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (Math.abs(this.vx) + Math.abs(this.vy) > 12) this.headBob += dt * 11;

    /* --- shooting --- */
    const sd = Input.shootDir();
    if (sd >= 0) {
      this.facing = sd;
      if (this.shootCd <= 0) {
        this.fire(sd, game);
        this.shootCd = 1 / Math.max(0.6, this.fireRate);
      }
    } else if (mv.x !== 0 || mv.y !== 0) {
      if (Math.abs(mv.x) > Math.abs(mv.y)) this.facing = mv.x > 0 ? 1 : 3;
      else this.facing = mv.y > 0 ? 2 : 0;
    }

    /* --- bombs --- */
    if (Input.bombPressed() && this.bombs > 0) {
      this.bombs--;
      const d = DIRS[this.facing];
      room.bombs.push(new Bomb(this.x + d.dx * 6, this.y + d.dy * 6, {
        radius: 96 * this.bombPower,
        damage: 40 * this.bombPower,
        vx: this.vx * 0.35, vy: this.vy * 0.35
      }));
    }

    /* --- collision (pits block you too) --- */
    const solids = room.getBlockers();
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < solids.length; i++) {
        const n = resolveCircleRect(this, solids[i]);
        if (n) {
          if (n.x !== 0) this.vx = 0;
          if (n.y !== 0) this.vy = 0;
        }
      }
    }

    /* --- familiars --- */
    for (let i = 0; i < this.familiars.length; i++) {
      this.updateFamiliar(this.familiars[i], i, dt, room, game);
    }

    /* --- burning aura --- */
    if (this.aura > 0) {
      const R = 54 + this.aura * 10;
      for (let i = 0; i < room.enemies.length; i++) {
        const e = room.enemies[i];
        if (e.spawnT > 0 || e.isInnocent) continue;
        if (dist2(this.x, this.y, e.x, e.y) < (R + e.r) * (R + e.r)) {
          e.hurt(this.aura * 9 * dt, 0, 0, game);
        }
      }
      if (Math.random() < 0.5) {
        const a = Math.random() * 6.28;
        Particles.add({
          x: this.x + Math.cos(a) * R * 0.8, y: this.y + Math.sin(a) * R * 0.8,
          vx: Math.cos(a) * 20, vy: -30, r: rand(2, 4), life: 0.4,
          color: '#ff8a3c', glow: true, gravity: -40
        });
      }
    }
  }

  updateFamiliar(f, idx, dt, room, game) {
    const orbitR = 52 + idx * 10;
    f.a += dt * 1.9;
    const tx = this.x + Math.cos(f.a) * orbitR;
    const ty = this.y + Math.sin(f.a) * orbitR * 0.62;
    f.x = f.x === undefined ? tx : lerp(f.x, tx, Math.min(1, 9 * dt));
    f.y = f.y === undefined ? ty : lerp(f.y, ty, Math.min(1, 9 * dt));
    f.cd = (f.cd || 0) - dt;

    if (f.cd <= 0) {
      let target = null, bd = 1e9;
      for (let i = 0; i < room.enemies.length; i++) {
        const e = room.enemies[i];
        if (e.spawnT > 0 || e.isInnocent) continue;
        const d = dist2(f.x, f.y, e.x, e.y);
        if (d < bd) { bd = d; target = e; }
      }
      if (target && bd < 420 * 420) {
        f.cd = f.type === 'cherub' ? 0.55 : 0.75;
        const n = normalizeTo(f.x, f.y, target.x, target.y);
        const sp = f.type === 'cherub' ? 460 : 400;
        room.projectiles.push(new Projectile(f.x, f.y, n.x * sp, n.y * sp, {
          r: 5.5, damage: f.type === 'cherub' ? 3.2 : 2.2, life: 0.8,
          friendly: true, color: f.type === 'cherub' ? '#ffe9a0' : '#b8ffd0',
          fx: { homing: f.type === 'cherub' ? 0.5 : 0, knock: 1 }
        }));
      } else {
        f.cd = 0.2;
      }
    }
  }

  fire(dir, game) {
    const d = DIRS[dir];
    this.shotCount++;

    /* Brimstone: every fifth shot comes out as a beam instead. */
    if (this.brimstone > 0 && this.shotCount % 5 === 0) {
      game.room.beams.push(new Beam(this.x, this.y - 6, Math.atan2(d.dy, d.dx), {
        len: 760, width: 20 + this.brimstone * 4,
        damage: this.damage * 1.5, friendly: true,
        color: '#ff4a5e', charge: 0.12, life: 0.3
      }));
      game.shake(4);
      return;
    }

    const count = Math.max(1, this.shots);
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2);
      const perpX = -d.dy, perpY = d.dx;
      const spread = off * 0.1;
      const vx = (d.dx * Math.cos(spread) - d.dy * Math.sin(spread)) * this.shotSpeed + this.vx * 0.32;
      const vy = (d.dx * Math.sin(spread) + d.dy * Math.cos(spread)) * this.shotSpeed + this.vy * 0.32;
      game.room.projectiles.push(new Projectile(
        this.x + d.dx * 14 + perpX * off * 9,
        this.y + d.dy * 10 - 6 + perpY * off * 9,
        vx, vy, {
          r: clamp((5 + this.damage * 0.55) * this.tearSize, 5, 17),
          damage: this.damage / (count > 1 ? 1.35 : 1),
          life: this.tearLife,
          friendly: true,
          color: this.fx.poison ? '#c6f07a' : (this.fx.freeze ? '#c8f2ff' : '#a8e8ff'),
          fx: this.fx
        }));
    }
  }

  draw(ctx, game) {
    /* familiars sit behind the player */
    for (let i = 0; i < this.familiars.length; i++) {
      const f = this.familiars[i];
      if (f.x === undefined) continue;
      if (f.type === 'cherub') {
        fillOrb(ctx, f.x, f.y, 10, '#ffe6c8');
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        ctx.beginPath(); ctx.ellipse(f.x - 12, f.y - 2, 7, 4, -0.4, 0, 6.3); ctx.fill();
        ctx.beginPath(); ctx.ellipse(f.x + 12, f.y - 2, 7, 4, 0.4, 0, 6.3); ctx.fill();
        strokeCircle(ctx, f.x, f.y - 15, 6, '#ffe9a0', 2);
        Renderer.addLight(f.x, f.y, 110, '#ffe9a0', 0.5);
      } else {
        const w = Math.sin(game.time * 30 + i) * 4;
        ctx.fillStyle = 'rgba(220,225,240,.5)';
        ctx.beginPath(); ctx.ellipse(f.x - 8, f.y - 3 + w * .3, 6, 3.5, -.5, 0, 6.3); ctx.fill();
        ctx.beginPath(); ctx.ellipse(f.x + 8, f.y - 3 - w * .3, 6, 3.5, .5, 0, 6.3); ctx.fill();
        fillOrb(ctx, f.x, f.y, 8, '#4a4654');
      }
    }

    if (this.invuln > 0 && Math.floor(this.invuln * 14) % 2 === 0) return;

    const bob = Math.sin(this.headBob) * 2.2;
    const squash = 1 + Math.sin(this.headBob * 2) * 0.04;

    dropShadow(ctx, this.x, this.y + 16, 14, 6, 0.36);

    /* burning aura ring */
    if (this.aura > 0) {
      const R = 54 + this.aura * 10;
      const g = ctx.createRadialGradient(this.x, this.y, R * 0.4, this.x, this.y, R);
      g.addColorStop(0, 'rgba(255,120,40,0)');
      g.addColorStop(1, 'rgba(255,120,40,0.22)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(this.x, this.y, R, 0, 6.3); ctx.fill();
    }

    /* body */
    const skin = this.hurtFlash > 0 ? '#ffb0b0' : shade(this.character.skin, -12);
    ctx.save();
    const bg = ctx.createLinearGradient(this.x - 10, this.y, this.x + 10, this.y + 16);
    bg.addColorStop(0, shade(skin, 18));
    bg.addColorStop(1, shade(skin, -40));
    ctx.fillStyle = bg;
    roundRect(ctx, this.x - 10, this.y + 1, 20, 15 * squash, 6);
    ctx.fill();
    ctx.restore();

    /* head */
    const hy = this.y - 9 + bob;
    fillOrb(ctx, this.x, hy, 14, this.hurtFlash > 0 ? '#ffc4c4' : this.character.skin,
      { glossA: 0.3 });
    if (this.character.cap) this.character.cap(ctx, this.x, hy, game.time);

    const d = DIRS[this.facing];
    const ex = d.dx * 3.2, ey = d.dy * 2.6;
    if (this.facing === 0) {
      fillCircle(ctx, this.x, hy - 2, 11, 'rgba(246,214,180,0.95)');
    } else {
      fillCircle(ctx, this.x - 4.6 + ex, hy + ey, 3.3, '#2b2230');
      fillCircle(ctx, this.x + 4.6 + ex, hy + ey, 3.3, '#2b2230');
      fillCircle(ctx, this.x - 5.2 + ex, hy + ey - 1, 1.1, 'rgba(255,255,255,0.8)');
      fillCircle(ctx, this.x + 4.0 + ex, hy + ey - 1, 1.1, 'rgba(255,255,255,0.8)');
    }

    /* shield bubble */
    if (this.shield > 0) {
      ctx.save();
      ctx.globalAlpha = 0.5 + Math.sin(game.time * 4) * 0.12;
      strokeCircle(ctx, this.x, this.y, 26, '#ffe9a0', 2.5);
      ctx.globalAlpha = 0.12;
      fillCircle(ctx, this.x, this.y, 26, '#ffe9a0');
      ctx.restore();
      Renderer.addGlow(this.x, this.y, 60, '#ffe9a0', 0.4);
    }

    /* the player always carries their own little light */
    Renderer.addLight(this.x, this.y - 4, 210, '#ffe2c0', 0.62);
  }
}
