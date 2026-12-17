/* =========================================================================
   characters.js -- who you take down there.

   Each one is a different way to play, not a different skin: different
   health, different numbers, and one thing nobody else can do. They are
   applied to a fresh Player before the first floor is built.

   `apply` runs after the base stats are set, so it can add, subtract or
   overwrite freely. `crest` draws the little portrait used on the select
   screen; `cap` draws whatever sits on the player's head in game.
   ========================================================================= */

const CHARACTERS = [
  {
    id: 'saac',
    name: 'SAAC',
    title: 'the ordinary one',
    blurb: 'Three hearts, a spare bomb and better luck than he deserves. Everything else is measured against him.',
    skin: '#ffe3c4',
    accent: '#d8d2e4',
    apply: function (p) {
      /* the baseline, plus the small comforts of being nobody special */
      p.bombs = 2;
      p.luck += 0.75;
      p.coinLuck += 0.25;
    },
    cap: function (ctx, x, y) {
      /* a single tuft of hair */
      ctx.strokeStyle = '#b89a72';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x, y - 12);
      ctx.quadraticCurveTo(x + 5, y - 20, x + 1, y - 22);
      ctx.stroke();
    }
  },

  {
    id: 'mags',
    name: 'MAGS',
    title: 'the short fuse',
    blurb: 'Two hearts, and tears that hit like a thrown brick. Mistakes are expensive.',
    skin: '#ffd2c0',
    accent: '#e8404a',
    apply: function (p) {
      p.maxHealth = 4; p.health = 4;
      p.damage *= 1.38;
      p.fireRate *= 1.06;
      p.speed *= 1.02;
    },
    cap: function (ctx, x, y) {
      ctx.fillStyle = '#b8323c';
      ctx.beginPath();
      ctx.moveTo(x - 13, y - 8);
      ctx.quadraticCurveTo(x, y - 26, x + 13, y - 8);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(x - 9, y - 11);
      ctx.quadraticCurveTo(x - 3, y - 21, x + 2, y - 13);
      ctx.closePath(); ctx.fill();
    }
  },

  {
    id: 'hob',
    name: 'HOB',
    title: 'the heavy',
    blurb: 'Four hearts, slow feet, and a shot that throws things across the room.',
    skin: '#e8c8a0',
    accent: '#8a7a5a',
    apply: function (p) {
      p.maxHealth = 8; p.health = 8;
      p.speed *= 0.84;
      p.damage *= 1.25;
      p.fireRate *= 0.82;
      p.fx.knock = 2.4;
      p.tearSize += 2;
    },
    cap: function (ctx, x, y) {
      ctx.fillStyle = '#6d6252';
      roundRect(ctx, x - 14, y - 16, 28, 8, 3); ctx.fill();
      ctx.fillStyle = '#857a66';
      roundRect(ctx, x - 9, y - 23, 18, 9, 3); ctx.fill();
    }
  },

  {
    id: 'wisp',
    name: 'WISP',
    title: 'the half-there',
    blurb: 'One heart, two souls, quick as anything, and tears that ignore walls.',
    skin: '#d8e4ff',
    accent: '#8fb8ff',
    apply: function (p) {
      p.maxHealth = 2; p.health = 2;
      p.soulHearts = 4;
      p.speed *= 1.18;
      p.fireRate *= 1.08;
      p.damage *= 0.9;
      p.fx.spectral = true;
      p.shotSpeed *= 1.08;
    },
    cap: function (ctx, x, y, t) {
      const b = Math.sin((t || 0) * 3) * 1.5;
      ctx.save();
      ctx.globalAlpha = 0.75;
      strokeCircle(ctx, x, y - 20 + b, 7, '#bcd4ff', 2);
      ctx.restore();
    }
  },

  {
    id: 'cass',
    name: 'CASS',
    title: 'the one with the bag',
    blurb: 'Pockets full of bombs, a nose for cracked walls, and the law never quite gets a look at her.',
    skin: '#f0d0b0',
    accent: '#9cb84a',
    apply: function (p) {
      p.bombs = 6;
      p.bombPower = 1.35;
      p.heatResist += 1;
      p.coins = 8;
      p.coinLuck += 0.5;
      p.damage *= 0.95;
      p.findsSecrets = true;      // sealed walls show up on her map
    },
    cap: function (ctx, x, y) {
      ctx.fillStyle = '#4a5a2a';
      roundRect(ctx, x - 13, y - 18, 26, 9, 4); ctx.fill();
      ctx.fillStyle = '#6b8a3a';
      roundRect(ctx, x - 13, y - 13, 26, 4, 2); ctx.fill();
      ctx.fillStyle = '#2d2a35';
      fillCircle(ctx, x + 9, y - 14, 3, '#2d2a35');
    }
  },

  {
    id: 'pike',
    name: 'PIKE',
    title: 'the one who brought a friend',
    blurb: 'Weaker on his own, but something follows him around and shoots back.',
    skin: '#e0d0c0',
    accent: '#b47aff',
    apply: function (p) {
      p.maxHealth = 6; p.health = 6;
      p.damage *= 0.82;
      p.fireRate *= 0.95;
      p.familiars.push({ type: 'fly', angle: 0, cd: 0 });
      p.luck += 1;
    },
    cap: function (ctx, x, y) {
      ctx.strokeStyle = '#8a5ad0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 10, y - 13); ctx.lineTo(x - 5, y - 21);
      ctx.moveTo(x + 10, y - 13); ctx.lineTo(x + 5, y - 21);
      ctx.stroke();
      fillCircle(ctx, x - 5, y - 22, 2.4, '#b47aff');
      fillCircle(ctx, x + 5, y - 22, 2.4, '#b47aff');
    }
  }
];

const CHARACTERS_BY_ID = {};
for (let i = 0; i < CHARACTERS.length; i++) CHARACTERS_BY_ID[CHARACTERS[i].id] = CHARACTERS[i];

function characterAt(index) {
  const n = CHARACTERS.length;
  return CHARACTERS[((index % n) + n) % n];
}

/* The portrait on the select screen: the same head the game draws, bigger. */
function drawCharacterPortrait(ctx, c, x, y, s, t) {
  const r = 20 * s;
  dropShadow(ctx, x, y + r + 8 * s, r * 0.9, r * 0.36, 0.4);

  /* body */
  ctx.fillStyle = shade(c.skin, -32);
  roundRect(ctx, x - 14 * s, y + 6 * s, 28 * s, 20 * s, 8 * s); ctx.fill();

  /* head */
  fillOrb(ctx, x, y - 4 * s, r, c.skin, { glossA: 0.3 });
  fillCircle(ctx, x - 6.6 * s, y - 3 * s, 4.6 * s, '#2b2230');
  fillCircle(ctx, x + 6.6 * s, y - 3 * s, 4.6 * s, '#2b2230');
  fillCircle(ctx, x - 7.6 * s, y - 4.6 * s, 1.6 * s, 'rgba(255,255,255,0.85)');
  fillCircle(ctx, x + 5.6 * s, y - 4.6 * s, 1.6 * s, 'rgba(255,255,255,0.85)');

  if (c.cap) {
    ctx.save();
    ctx.translate(x, y - 4 * s);
    ctx.scale(s * 1.35, s * 1.35);
    ctx.translate(-x, -(y - 4 * s));
    c.cap(ctx, x, y - 4 * s, t);
    ctx.restore();
  }
}
