/* =========================================================================
   pickups.js -- everything lying on the floor: hearts, coins, bombs,
   items on pedestals (free, for sale, or paid for in heart containers),
   the trapdoor down, and the devil/angel portals.
   ========================================================================= */

class Pickup {
  constructor(x, y, kind, item, opts) {
    const o = opts || {};
    this.x = x; this.y = y;
    this.kind = kind;                 // half | full | coin | bomb | item
    this.item = item || null;
    this.r = kind === 'item' ? 22 : 13;
    this.dead = false;
    this.bob = Math.random() * 6.28;
    this.spawnT = 0;
    this.price = o.price || 0;        // coins (shop)
    this.heartCost = o.heartCost || 0;// heart containers (devil room)
    this.vx = o.vx || 0; this.vy = o.vy || 0;
    this.hintT = 0;
  }

  update(dt, room, game) {
    this.bob += dt * 3;
    this.spawnT += dt;
    if (this.hintT > 0) this.hintT -= dt;

    /* scatter momentum */
    if (this.vx || this.vy) {
      this.x += this.vx * dt; this.y += this.vy * dt;
      const d = Math.max(0, 1 - 6 * dt);
      this.vx *= d; this.vy *= d;
      this.x = clamp(this.x, TILE + 10, ROOM_W - TILE - 10);
      this.y = clamp(this.y, TILE + 10, ROOM_H - TILE - 10);
    }

    /* magnet */
    const p = game.player;
    if (p.magnet > 0 && this.kind !== 'item' && this.spawnT > 0.3) {
      const d = dist(this.x, this.y, p.x, p.y);
      if (d < p.magnet) {
        const n = normalizeTo(this.x, this.y, p.x, p.y);
        const pull = (1 - d / p.magnet) * 320;
        this.x += n.x * pull * dt;
        this.y += n.y * pull * dt;
      }
    }
  }

  /* Returns true if consumed. */
  collect(player, game) {
    switch (this.kind) {
      case 'coin':
        player.addCoins(1);
        Music.sting('coin');
        Particles.sparks(this.x, this.y, 8, '#ffe79a', 150);
        this.dead = true;
        return true;

      case 'bomb':
        player.bombs = Math.min(99, player.bombs + 1);
        Particles.burst(this.x, this.y, 8, '#8a8f9c', 140, 4);
        this.dead = true;
        return true;

      case 'soul':
        player.addSoul(2);
        Particles.burst(this.x, this.y, 14, '#8fb8ff', 180, 5, { glow: true });
        Particles.ring(this.x, this.y, 6, 54, '#cfe0ff', 0.45);
        this.dead = true;
        return true;

      case 'half':
      case 'full': {
        const amount = this.kind === 'full' ? 2 : 1;
        if (player.health >= player.maxHealth) return false;
        player.heal(amount);
        Particles.burst(this.x, this.y, 10, '#e8404a', 150, 4);
        this.dead = true;
        return true;
      }

      case 'item': {
        /* a shop item: buy it, or take it and face the consequences */
        if (this.price > 0) {
          if (player.coins >= this.price) {
            player.coins -= this.price;
            game.giveItem(this.item, this);
            this.dead = true;
            return true;
          }
          if (Input.stealing()) { game.onSteal(this); return true; }
          if (this.hintT <= 0) {
            this.hintT = 2.4;
            game.showToast(this.item.name + '  --  ' + this.price + ' COINS',
              'you have ' + player.coins + '. hold SHIFT to steal it.');
          }
          return false;
        }

        /* a devil deal: paid for in heart containers */
        if (this.heartCost > 0) {
          if (player.maxHealth - this.heartCost < 2) {
            if (this.hintT <= 0) {
              this.hintT = 2.4;
              game.showToast('NOT ENOUGH LEFT OF YOU', 'that deal costs a heart container you need');
            }
            return false;
          }
          player.maxHealth -= this.heartCost;
          player.health = Math.min(player.health, player.maxHealth);
          game.shake(10);
          Particles.ring(this.x, this.y, 10, 120, '#c0303c', 0.6);
          game.giveItem(this.item, this);
          this.dead = true;
          return true;
        }

        /* free */
        if (Input.stealing() && game.room.type === ROOM_SHOP) { game.onSteal(this); return true; }
        game.giveItem(this.item, this);
        this.dead = true;
        return true;
      }
    }
    return false;
  }

  draw(ctx, game) {
    const bob = Math.sin(this.bob) * 3;

    if (this.kind === 'item') {
      dropShadow(ctx, this.x, this.y + 26, 24, 9, 0.38);
      /* pedestal */
      ctx.fillStyle = '#6d6472';
      roundRect(ctx, this.x - 16, this.y + 2, 32, 24, 5); ctx.fill();
      ctx.fillStyle = '#8a8091';
      roundRect(ctx, this.x - 22, this.y - 4, 44, 10, 5); ctx.fill();

      const glowColor = this.heartCost > 0 ? '#ff4a5a' :
        (this.item && this.item.pool === 'angel' ? '#ffe9a0' : '#fff4c8');
      const g = ctx.createRadialGradient(this.x, this.y - 18 + bob, 2, this.x, this.y - 18 + bob, 36);
      g.addColorStop(0, rgba(glowColor, 0.3));
      g.addColorStop(1, rgba(glowColor, 0));
      ctx.fillStyle = g;
      ctx.fillRect(this.x - 40, this.y - 58 + bob, 80, 80);

      this.item.draw(ctx, this.x, this.y - 18 + bob, 34);
      Renderer.addLight(this.x, this.y - 18, 180, glowColor, 0.65);
      Renderer.addGlow(this.x, this.y - 18 + bob, 40, glowColor, 0.35);

      if (this.price > 0) {
        const afford = game.player.coins >= this.price;
        drawCoin(ctx, this.x - 11, this.y + 40, 7, game.time * 2);
        drawText(ctx, String(this.price), this.x + 4, this.y + 45, {
          font: 'bold 16px "Courier New", monospace',
          color: afford ? '#ffe79a' : '#b06a6a', align: 'center'
        });
      } else if (this.heartCost > 0) {
        drawHeart(ctx, this.x, this.y + 32, 18, 1, '#c0303c');
        drawText(ctx, 'x' + (this.heartCost / 2), this.x + 16, this.y + 46, {
          font: 'bold 14px "Courier New", monospace', color: '#ff8a9a'
        });
      }
      return;
    }

    dropShadow(ctx, this.x, this.y + 12, 11, 5, 0.3);

    switch (this.kind) {
      case 'coin':
        drawCoin(ctx, this.x, this.y - 8 + bob, 10, this.bob * 1.6);
        Renderer.addGlow(this.x, this.y - 8 + bob, 20, '#f0c53c', 0.4);
        break;
      case 'bomb':
        fillOrb(ctx, this.x, this.y - 8 + bob, 12, '#2d2a35');
        ctx.strokeStyle = '#b6a98f'; ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(this.x + 4, this.y - 18 + bob);
        ctx.quadraticCurveTo(this.x + 11, this.y - 26 + bob, this.x + 6, this.y - 30 + bob);
        ctx.stroke();
        break;
      case 'soul':
        drawHeart(ctx, this.x, this.y - 10 + bob, 22, 1, '#7fa8f0');
        ctx.save();
        ctx.globalAlpha = 0.35 + Math.sin(this.bob * 2) * 0.12;
        drawHeart(ctx, this.x, this.y - 12 + bob, 28, 1, '#cfe0ff');
        ctx.restore();
        Renderer.addGlow(this.x, this.y - 6 + bob, 30, '#8fb8ff', 0.5);
        Renderer.addLight(this.x, this.y - 6, 120, '#6f9dff', 0.45);
        break;
      default:
        drawHeart(ctx, this.x, this.y - 10 + bob, 22, this.kind === 'full' ? 1 : 0.5);
        Renderer.addGlow(this.x, this.y - 4 + bob, 22, '#e8404a', 0.3);
    }
  }
}

/* ---- Trapdoor: appears when the boss dies ------------------------------ */
class Trapdoor {
  constructor(x, y) {
    this.x = x; this.y = y; this.r = 26;
    this.t = 0;
    this.open = 0;
  }
  update(dt) { this.t += dt; this.open = Math.min(1, this.open + dt * 1.6); }
  draw(ctx) {
    const o = this.open;
    ctx.save();
    ctx.fillStyle = '#0a0810';
    ctx.beginPath(); ctx.ellipse(this.x, this.y, 30 * o, 18 * o, 0, 0, 6.3); ctx.fill();
    const g = ctx.createRadialGradient(this.x, this.y, 2, this.x, this.y, 30 * o);
    g.addColorStop(0, 'rgba(120,80,200,0.5)');
    g.addColorStop(1, 'rgba(60,20,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(this.x, this.y, 30 * o, 18 * o, 0, 0, 6.3); ctx.fill();
    /* hatch boards flung open */
    ctx.fillStyle = '#4a3a2c';
    ctx.save();
    ctx.translate(this.x - 30, this.y);
    ctx.rotate(-0.5 * o);
    ctx.fillRect(-26, -7, 28, 14);
    ctx.restore();
    ctx.save();
    ctx.translate(this.x + 30, this.y);
    ctx.rotate(0.5 * o);
    ctx.fillRect(-2, -7, 28, 14);
    ctx.restore();
    ctx.strokeStyle = 'rgba(160,110,255,' + (0.3 + Math.sin(this.t * 3) * 0.15) + ')';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(this.x, this.y, 30 * o, 18 * o, 0, 0, 6.3); ctx.stroke();
    ctx.restore();
    Renderer.addLight(this.x, this.y, 170, '#8a4ad0', 0.55);
    Renderer.addGlow(this.x, this.y, 46, '#9a5ae0', 0.4);
  }
}

/* ---- Portal: red to the devil room, white to the angel room ---------- */
class Portal {
  constructor(x, y, kind) {
    this.x = x; this.y = y; this.r = 28;
    this.kind = kind;                 // 'devil' | 'angel'
    this.t = Math.random() * 6;
    this.color = kind === 'devil' ? '#e03040' : '#ffe9a0';
  }
  update(dt) { this.t += dt; }
  draw(ctx) {
    const pulse = 1 + Math.sin(this.t * 2.6) * 0.07;
    ctx.save();
    for (let i = 4; i >= 1; i--) {
      ctx.globalAlpha = 0.14 * i;
      fillCircle(ctx, this.x, this.y, this.r * pulse * (i / 3), this.color);
    }
    ctx.globalAlpha = 1;
    fillCircle(ctx, this.x, this.y, this.r * 0.42 * pulse, this.kind === 'devil' ? '#2a0608' : '#fffdf4');
    ctx.strokeStyle = this.color; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const a = this.t * (1.2 + i * 0.4) + i * 2;
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, this.r * (0.6 + i * 0.16) * pulse, this.r * 0.3 * pulse, a, 0, 6.3);
      ctx.stroke();
    }
    ctx.restore();
    Renderer.addLight(this.x, this.y, 260, this.color, 0.85);
    Renderer.addGlow(this.x, this.y, 70, this.color, 0.6);
  }
}
