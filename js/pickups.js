/* =========================================================================
   pickups.js -- things lying on the floor that the player walks over.

   Two kinds:
     - hearts ('half' heals 1 half-heart, 'full' heals 2)
     - items  (a passive item sitting on a pedestal)
   ========================================================================= */

class Pickup {
  constructor(x, y, kind, item) {
    this.x = x;
    this.y = y;
    this.kind = kind;          // 'half' | 'full' | 'item'
    this.item = item || null;  // only for kind === 'item'
    this.r = kind === 'item' ? 22 : 14;
    this.dead = false;
    this.bob = Math.random() * Math.PI * 2;
    this.spawnT = 0;
  }

  update(dt) {
    this.bob += dt * 3;
    this.spawnT += dt;
  }

  /* Called when the player overlaps. Returns true if it was consumed. */
  collect(player, game) {
    if (this.kind === 'item') {
      player.addItem(this.item);
      game.showToast(this.item.name, this.item.desc);
      Particles.burst(this.x, this.y, 18, this.item.color, 190, 5);
      this.dead = true;
      return true;
    }
    const amount = this.kind === 'full' ? 2 : 1;
    if (player.health >= player.maxHealth) return false;  // don't waste it
    player.heal(amount);
    Particles.burst(this.x, this.y, 10, '#e8404a', 150, 4);
    this.dead = true;
    return true;
  }

  draw(ctx) {
    const bob = Math.sin(this.bob) * 3;

    if (this.kind === 'item') {
      /* pedestal */
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(this.x, this.y + 26, 24, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6d6472';
      roundRect(ctx, this.x - 16, this.y + 2, 32, 24, 5);
      ctx.fill();
      ctx.fillStyle = '#8a8091';
      roundRect(ctx, this.x - 22, this.y - 4, 44, 10, 5);
      ctx.fill();

      /* glow + trinket */
      const g = ctx.createRadialGradient(this.x, this.y - 18 + bob, 2, this.x, this.y - 18 + bob, 34);
      g.addColorStop(0, 'rgba(255,255,220,0.35)');
      g.addColorStop(1, 'rgba(255,255,220,0)');
      ctx.fillStyle = g;
      ctx.fillRect(this.x - 36, this.y - 54 + bob, 72, 72);
      this.item.draw(ctx, this.x, this.y - 18 + bob, 34);
      return;
    }

    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + 12, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    drawHeart(ctx, this.x, this.y - 10 + bob, 22, this.kind === 'full' ? 1 : 0.5);
  }
}
