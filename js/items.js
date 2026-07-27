/* =========================================================================
   items.js -- passive items.

   Each item permanently modifies one or more player stats when collected.
   `draw` renders the little trinket both on its pedestal and in the HUD.
   ========================================================================= */

const ITEMS = [
  {
    id: 'rusty-nail',
    name: 'Rusty Nail',
    desc: 'DAMAGE UP',
    color: '#c8a35a',
    apply: function (p) { p.damage += 1.6; },
    draw: function (ctx, x, y, s) {
      ctx.fillStyle = '#c8a35a';
      ctx.fillRect(x - s * 0.09, y - s * 0.45, s * 0.18, s * 0.9);
      ctx.fillStyle = '#8e6f34';
      ctx.fillRect(x - s * 0.3, y - s * 0.5, s * 0.6, s * 0.16);
    }
  },
  {
    id: 'track-shoes',
    name: 'Track Shoes',
    desc: 'SPEED UP',
    color: '#5fd0e0',
    apply: function (p) { p.speed += 48; },
    draw: function (ctx, x, y, s) {
      ctx.fillStyle = '#5fd0e0';
      roundRect(ctx, x - s * 0.45, y - s * 0.1, s * 0.9, s * 0.45, s * 0.14);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - s * 0.3, y - s * 0.34, s * 0.16, s * 0.3);
      ctx.fillRect(x + s * 0.06, y - s * 0.34, s * 0.16, s * 0.3);
    }
  },
  {
    id: 'twitchy-finger',
    name: 'Twitchy Finger',
    desc: 'FIRE RATE UP',
    color: '#f0a8c0',
    apply: function (p) { p.fireRate += 0.9; },
    draw: function (ctx, x, y, s) {
      ctx.fillStyle = '#f0b8c8';
      roundRect(ctx, x - s * 0.18, y - s * 0.5, s * 0.36, s * 0.8, s * 0.16);
      ctx.fill();
      ctx.fillStyle = '#d98ea4';
      roundRect(ctx, x - s * 0.34, y - s * 0.05, s * 0.68, s * 0.4, s * 0.14);
      ctx.fill();
    }
  },
  {
    id: 'spectral-lens',
    name: 'Spectral Lens',
    desc: 'RANGE + SHOT SPEED UP',
    color: '#b0e8ff',
    apply: function (p) { p.shotSpeed += 110; p.tearLife += 0.22; },
    draw: function (ctx, x, y, s) {
      fillCircle(ctx, x, y, s * 0.42, 'rgba(176,232,255,0.85)');
      strokeCircle(ctx, x, y, s * 0.42, '#4a7f96', 3);
      fillCircle(ctx, x - s * 0.14, y - s * 0.14, s * 0.12, 'rgba(255,255,255,0.9)');
    }
  },
  {
    id: 'iron-bulb',
    name: 'Iron Bulb',
    desc: 'HP UP',
    color: '#e8404a',
    apply: function (p) { p.maxHealth += 2; p.heal(2); },
    draw: function (ctx, x, y, s) {
      drawHeart(ctx, x, y - s * 0.42, s * 0.85, 1, '#c0424c');
      ctx.strokeStyle = '#8d8f9c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x - s * 0.42, y + s * 0.05);
      ctx.lineTo(x + s * 0.42, y + s * 0.05);
      ctx.stroke();
    }
  },
  {
    id: 'clot-of-blood',
    name: 'Clot of Blood',
    desc: 'DAMAGE + HP UP',
    color: '#a02a3a',
    apply: function (p) { p.damage += 0.8; p.maxHealth += 2; p.heal(2); },
    draw: function (ctx, x, y, s) {
      fillCircle(ctx, x, y, s * 0.4, '#a02a3a');
      fillCircle(ctx, x - s * 0.22, y + s * 0.16, s * 0.2, '#7e1e2c');
      fillCircle(ctx, x + s * 0.2, y - s * 0.18, s * 0.16, '#c4384a');
    }
  },
  {
    id: 'moms-thimble',
    name: "Mom's Thimble",
    desc: 'FIRE RATE + SPEED UP',
    color: '#d0d4dc',
    apply: function (p) { p.fireRate += 0.5; p.speed += 26; },
    draw: function (ctx, x, y, s) {
      ctx.fillStyle = '#d0d4dc';
      roundRect(ctx, x - s * 0.28, y - s * 0.36, s * 0.56, s * 0.72, s * 0.18);
      ctx.fill();
      ctx.fillStyle = '#8f939c';
      ctx.fillRect(x - s * 0.28, y + s * 0.18, s * 0.56, s * 0.12);
    }
  },
  {
    id: 'polyp',
    name: 'Angry Polyp',
    desc: 'BIG DAMAGE UP, FIRE RATE DOWN',
    color: '#e07030',
    apply: function (p) { p.damage += 2.4; p.fireRate = Math.max(0.9, p.fireRate - 0.35); },
    draw: function (ctx, x, y, s) {
      fillCircle(ctx, x, y + s * 0.08, s * 0.38, '#e07030');
      fillCircle(ctx, x - s * 0.12, y - s * 0.04, s * 0.1, '#fff');
      fillCircle(ctx, x + s * 0.12, y - s * 0.04, s * 0.1, '#fff');
      fillCircle(ctx, x - s * 0.12, y - s * 0.02, s * 0.05, '#000');
      fillCircle(ctx, x + s * 0.12, y - s * 0.02, s * 0.05, '#000');
    }
  }
];

/* Returns an item the player does not already own (falls back to any). */
function pickItem(owned) {
  const pool = ITEMS.filter(function (it) {
    return !owned.some(function (o) { return o.id === it.id; });
  });
  return choice(pool.length ? pool : ITEMS);
}
