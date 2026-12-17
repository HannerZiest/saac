/* =========================================================================
   items.js -- passive items.

   Every item permanently rewrites part of the player. Plain stat items
   add numbers; the interesting ones set flags on `player.fx`, which tears
   copy when they are fired, so one flag system drives homing, piercing,
   freezing, poison, explosions, chaining and the rest.

   Pools decide where an item can show up:
     treasure  the item room on each floor
     shop      bought with coins (or stolen)
     boss      dropped in the middle of the room when a boss dies
     devil     costs a heart container, always stronger
     angel     free, holy, usually a whole new mechanic
     secret    tucked behind a bombable wall
   ========================================================================= */

const ITEMS = [

  /* ---------------- treasure: the bread and butter ------------------- */
  {
    id: 'rusty-nail', name: 'Rusty Nail', desc: 'DAMAGE UP',
    flavor: 'it was in the wall. now it is in you.',
    pool: 'treasure', color: '#c8a35a',
    apply: function (p) { p.damage += 1.6; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#c8a35a'; c.fillRect(x - s * .07, y - s * .44, s * .14, s * .88);
      c.fillStyle = '#8e6f34'; c.fillRect(x - s * .28, y - s * .5, s * .56, s * .15);
      c.fillStyle = 'rgba(120,60,30,.55)'; c.fillRect(x - s * .07, y, s * .14, s * .3);
    }
  },
  {
    id: 'track-shoes', name: 'Track Shoes', desc: 'SPEED UP',
    flavor: 'one size too small. you grow into panic.',
    pool: 'treasure', color: '#5fd0e0',
    apply: function (p) { p.speed += 46; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#5fd0e0'; roundRect(c, x - s * .45, y - s * .08, s * .9, s * .42, s * .14); c.fill();
      c.fillStyle = '#fff'; c.fillRect(x - s * .3, y - s * .34, s * .15, s * .3); c.fillRect(x + s * .08, y - s * .34, s * .15, s * .3);
      c.fillStyle = '#2b8fa0'; c.fillRect(x - s * .45, y + s * .24, s * .9, s * .1);
    }
  },
  {
    id: 'twitchy-finger', name: 'Twitchy Finger', desc: 'FIRE RATE UP',
    flavor: "it isn't yours and it won't stop moving.",
    pool: 'treasure', color: '#f0b8c8',
    apply: function (p) { p.fireRate += 0.85; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#f0b8c8'; roundRect(c, x - s * .16, y - s * .48, s * .32, s * .76, s * .15); c.fill();
      c.fillStyle = '#d98ea4'; roundRect(c, x - s * .32, y - s * .04, s * .64, s * .38, s * .13); c.fill();
      c.fillStyle = '#8e2d44'; c.fillRect(x - s * .16, y + s * .28, s * .32, s * .07);
    }
  },
  {
    id: 'spectral-lens', name: 'Spectral Lens', desc: 'RANGE + SHOT SPEED UP',
    flavor: 'everything looks further away through it.',
    pool: 'treasure', color: '#b0e8ff',
    apply: function (p) { p.shotSpeed += 105; p.tearLife += 0.2; },
    draw: function (c, x, y, s) {
      fillCircle(c, x, y, s * .4, 'rgba(176,232,255,.85)');
      strokeCircle(c, x, y, s * .4, '#4a7f96', 3);
      fillCircle(c, x - s * .13, y - s * .13, s * .11, 'rgba(255,255,255,.95)');
    }
  },
  {
    id: 'iron-bulb', name: 'Iron Bulb', desc: 'HP UP',
    flavor: 'screwed in where a rib used to be.',
    pool: 'treasure', color: '#e8404a',
    apply: function (p) { p.maxHealth += 2; p.heal(2); },
    draw: function (c, x, y, s) {
      drawHeart(c, x, y - s * .44, s * .82, 1, '#c0424c');
      c.strokeStyle = '#8d8f9c'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(x - s * .4, y + s * .06); c.lineTo(x + s * .4, y + s * .06); c.stroke();
    }
  },
  {
    id: 'bent-spoon', name: 'Bent Spoon', desc: 'TEARS SEEK',
    flavor: 'you bent it by staring. probably.',
    pool: 'treasure', color: '#d6dbe6',
    apply: function (p) { p.fx.homing += 0.45; },
    draw: function (c, x, y, s) {
      c.strokeStyle = '#d6dbe6'; c.lineWidth = s * .12; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - s * .3, y + s * .36); c.quadraticCurveTo(x + s * .3, y + s * .1, x + s * .1, y - s * .24); c.stroke();
      c.fillStyle = '#eef1f6'; c.beginPath(); c.ellipse(x + s * .06, y - s * .34, s * .15, s * .21, .2, 0, 6.3); c.fill();
    }
  },
  {
    id: 'glass-eye', name: 'Glass Eye', desc: 'PIERCING TEARS',
    flavor: 'it sees through things. so do your tears now.',
    pool: 'treasure', color: '#e8f4ff',
    apply: function (p) { p.fx.pierce = 1; },
    draw: function (c, x, y, s) {
      fillOrb(c, x, y, s * .4, '#f2f8ff', { gloss: true });
      fillCircle(c, x + s * .07, y, s * .17, '#2f7fd0');
      fillCircle(c, x + s * .07, y, s * .08, '#101018');
    }
  },
  {
    id: 'bottled-wasp', name: 'Bottled Wasp', desc: 'TEARS SPLIT ON IMPACT',
    flavor: 'shake before use. then run.',
    pool: 'treasure', color: '#f0c53c',
    apply: function (p) { p.fx.split = 1; },
    draw: function (c, x, y, s) {
      c.fillStyle = 'rgba(190,220,210,.5)'; roundRect(c, x - s * .24, y - s * .4, s * .48, s * .78, s * .14); c.fill();
      c.fillStyle = '#f0c53c'; c.beginPath(); c.ellipse(x, y + s * .08, s * .13, s * .2, 0, 0, 6.3); c.fill();
      c.fillStyle = '#2a2430'; c.fillRect(x - s * .13, y + s * .02, s * .26, s * .05); c.fillRect(x - s * .13, y + s * .14, s * .26, s * .05);
      c.strokeStyle = 'rgba(190,220,210,.8)'; c.lineWidth = 2; roundRect(c, x - s * .24, y - s * .4, s * .48, s * .78, s * .14); c.stroke();
    }
  },
  {
    id: 'ice-chip', name: 'Ice Chip', desc: 'TEARS FREEZE',
    flavor: 'from the back of the freezer. something is in it.',
    pool: 'treasure', color: '#9fe8ff',
    apply: function (p) { p.fx.freeze = 1; },
    draw: function (c, x, y, s) {
      c.strokeStyle = '#bff0ff'; c.lineWidth = s * .09; c.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = i * Math.PI / 3;
        c.beginPath(); c.moveTo(x - Math.cos(a) * s * .36, y - Math.sin(a) * s * .36);
        c.lineTo(x + Math.cos(a) * s * .36, y + Math.sin(a) * s * .36); c.stroke();
      }
      fillCircle(c, x, y, s * .1, '#eaffff');
    }
  },
  {
    id: 'toxic-gland', name: 'Toxic Gland', desc: 'TEARS POISON',
    flavor: 'still warm. still working.',
    pool: 'treasure', color: '#9ade3c',
    apply: function (p) { p.fx.poison = 1; },
    draw: function (c, x, y, s) {
      fillOrb(c, x, y, s * .36, '#8ac832');
      fillCircle(c, x - s * .14, y - s * .1, s * .08, '#d6ff7a');
      fillCircle(c, x + s * .12, y + s * .12, s * .06, '#5c8f1e');
      c.fillStyle = 'rgba(154,222,60,.5)'; c.beginPath(); c.ellipse(x, y - s * .4, s * .1, s * .14, 0, 0, 6.3); c.fill();
    }
  },
  {
    id: 'rubber-ball', name: 'Rubber Ball', desc: 'TEARS BOUNCE',
    flavor: 'came back. keeps coming back.',
    pool: 'treasure', color: '#ff7a4a',
    apply: function (p) { p.fx.bounce += 2; },
    draw: function (c, x, y, s) {
      fillOrb(c, x, y, s * .38, '#ff7a4a');
      c.strokeStyle = '#fff'; c.lineWidth = s * .08;
      c.beginPath(); c.arc(x, y, s * .38, -2.4, -0.8); c.stroke();
    }
  },
  {
    id: 'gunpowder-tin', name: 'Gunpowder Tin', desc: 'EXPLOSIVE TEARS',
    flavor: 'grandma kept sugar in one just like it.',
    pool: 'treasure', color: '#ff9a3c',
    apply: function (p) { p.fx.explosive = 1; p.damage += 0.4; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#6a6056'; roundRect(c, x - s * .3, y - s * .26, s * .6, s * .56, s * .08); c.fill();
      c.fillStyle = '#ff9a3c'; c.font = 'bold ' + (s * .34) + 'px "Courier New",monospace'; c.textAlign = 'center';
      c.fillText('TNT', x, y + s * .1);
      c.strokeStyle = '#2d2a26'; c.lineWidth = 2; roundRect(c, x - s * .3, y - s * .26, s * .6, s * .56, s * .08); c.stroke();
    }
  },
  {
    id: 'clot-of-blood', name: 'Clot of Blood', desc: 'DAMAGE + HP UP',
    flavor: 'yours, probably. hard to say down here.',
    pool: 'treasure', color: '#a02a3a',
    apply: function (p) { p.damage += 0.9; p.maxHealth += 2; p.heal(2); },
    draw: function (c, x, y, s) {
      fillOrb(c, x, y, s * .38, '#a02a3a');
      fillCircle(c, x - s * .2, y + s * .16, s * .17, '#7e1e2c');
      fillCircle(c, x + s * .19, y - s * .16, s * .13, '#c4384a');
    }
  },
  {
    id: 'cursed-doll', name: 'Cursed Doll', desc: 'BIG DAMAGE UP, HP DOWN',
    flavor: 'it is you. the stitching is generous.',
    pool: 'treasure', color: '#8c6a9c',
    apply: function (p) { p.damage += 3.2; p.maxHealth = Math.max(2, p.maxHealth - 2); p.health = Math.min(p.health, p.maxHealth); },
    draw: function (c, x, y, s) {
      c.fillStyle = '#c9b89c'; roundRect(c, x - s * .2, y - s * .1, s * .4, s * .44, s * .1); c.fill();
      fillCircle(c, x, y - s * .22, s * .2, '#dcccae');
      c.strokeStyle = '#4a2a3a'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(x - s * .09, y - s * .26); c.lineTo(x - s * .02, y - s * .19);
      c.moveTo(x - s * .02, y - s * .26); c.lineTo(x - s * .09, y - s * .19);
      c.moveTo(x + s * .03, y - s * .26); c.lineTo(x + s * .1, y - s * .19);
      c.moveTo(x + s * .1, y - s * .26); c.lineTo(x + s * .03, y - s * .19); c.stroke();
      c.strokeStyle = '#8c6a9c'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(x + s * .22, y - s * .3); c.lineTo(x + s * .02, y + s * .04); c.stroke();
    }
  },
  {
    id: 'four-leaf', name: 'Four-Leaf Clover', desc: 'LUCK UP: BETTER DROPS',
    flavor: 'picked from a crack in the floor.',
    pool: 'treasure', color: '#6ad06a',
    apply: function (p) { p.luck += 1; },
    draw: function (c, x, y, s) {
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + .78;
        c.fillStyle = i % 2 ? '#5bbd56' : '#6ad06a';
        c.beginPath(); c.ellipse(x + Math.cos(a) * s * .19, y + Math.sin(a) * s * .19, s * .17, s * .13, a, 0, 6.3); c.fill();
      }
      c.strokeStyle = '#3f8a3c'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(x, y + s * .14); c.quadraticCurveTo(x + s * .1, y + s * .34, x - s * .04, y + s * .46); c.stroke();
    }
  },
  {
    id: 'lodestone', name: 'Lodestone', desc: 'PICKUPS COME TO YOU',
    flavor: 'coins love you now. nothing else does.',
    pool: 'treasure', color: '#d05a5a',
    apply: function (p) { p.magnet += 150; },
    draw: function (c, x, y, s) {
      c.strokeStyle = '#d05a5a'; c.lineWidth = s * .17; c.lineCap = 'butt';
      c.beginPath(); c.arc(x, y + s * .08, s * .27, Math.PI, 0); c.stroke();
      c.fillStyle = '#d6dbe6'; c.fillRect(x - s * .36, y + s * .06, s * .18, s * .17); c.fillRect(x + s * .18, y + s * .06, s * .18, s * .17);
    }
  },
  {
    id: 'twin-tears', name: 'Twin Tears', desc: '+1 TEAR',
    flavor: 'you cry in stereo.',
    pool: 'treasure', color: '#a8e8ff',
    apply: function (p) { p.shots += 1; p.damage -= 0.5; },
    draw: function (c, x, y, s) {
      fillOrb(c, x - s * .17, y, s * .22, '#a8e8ff');
      fillOrb(c, x + s * .17, y + s * .06, s * .22, '#a8e8ff');
    }
  },
  {
    id: 'stone-fist', name: 'Stone Fist', desc: 'KNOCKBACK + DAMAGE UP',
    flavor: 'heavy enough to argue with.',
    pool: 'treasure', color: '#9a9088',
    apply: function (p) { p.fx.knock += 1.6; p.damage += 1.1; },
    draw: function (c, x, y, s) {
      fillOrb(c, x, y, s * .36, '#9a9088', { gloss: false });
      c.strokeStyle = '#5e564f'; c.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        c.beginPath(); c.moveTo(x - s * .3, y - s * .14 + i * s * .14); c.lineTo(x + s * .22, y - s * .18 + i * s * .14); c.stroke();
      }
    }
  },
  {
    id: 'hourglass', name: 'Cracked Hourglass', desc: 'ENEMIES MOVE SLOWER',
    flavor: 'the sand goes up sometimes.',
    pool: 'treasure', color: '#d8c89a',
    apply: function (p, game) { p.slowAura += 0.12; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#8a7a5a'; c.fillRect(x - s * .26, y - s * .4, s * .52, s * .08); c.fillRect(x - s * .26, y + s * .32, s * .52, s * .08);
      c.fillStyle = 'rgba(216,200,154,.8)';
      c.beginPath(); c.moveTo(x - s * .22, y - s * .32); c.lineTo(x + s * .22, y - s * .32); c.lineTo(x, y); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(x - s * .22, y + s * .32); c.lineTo(x + s * .22, y + s * .32); c.lineTo(x, y); c.closePath(); c.fill();
    }
  },
  {
    id: 'caffeine-pill', name: 'Caffeine Pill', desc: 'FIRE RATE UP, DAMAGE DOWN',
    flavor: 'three is a dose. you took the bottle.',
    pool: 'treasure', color: '#e8e4ee',
    apply: function (p) { p.fireRate += 1.5; p.damage = Math.max(1.5, p.damage - 1); p.speed += 12; },
    draw: function (c, x, y, s) {
      c.save(); c.translate(x, y); c.rotate(-.6);
      c.fillStyle = '#e8e4ee'; roundRect(c, -s * .3, -s * .14, s * .3, s * .28, s * .14); c.fill();
      c.fillStyle = '#d04a5a'; roundRect(c, 0, -s * .14, s * .3, s * .28, s * .14); c.fill();
      c.restore();
    }
  },
  {
    id: 'moth-wing', name: 'Moth Wing', desc: 'SPEED UP, TEARS PHASE THROUGH WALLS',
    flavor: 'it still twitches toward lamps.',
    pool: 'treasure', color: '#cfc4dd',
    apply: function (p) { p.fx.spectral = 1; p.speed += 20; },
    draw: function (c, x, y, s) {
      c.fillStyle = 'rgba(207,196,221,.8)';
      c.beginPath(); c.ellipse(x - s * .16, y, s * .2, s * .34, -.4, 0, 6.3); c.fill();
      c.beginPath(); c.ellipse(x + s * .16, y, s * .2, s * .34, .4, 0, 6.3); c.fill();
      c.fillStyle = '#6a5f78'; c.fillRect(x - s * .03, y - s * .3, s * .06, s * .6);
    }
  },
  {
    id: 'big-gulp', name: 'Big Gulp', desc: 'HUGE TEARS',
    flavor: 'swallowed wrong. it stayed.',
    pool: 'treasure', color: '#7fc6e8',
    apply: function (p) { p.tearSize += 0.5; p.damage += 1.3; p.fireRate = Math.max(1, p.fireRate - 0.3); },
    draw: function (c, x, y, s) { fillOrb(c, x, y, s * .42, '#7fc6e8'); }
  },

  /* ---------------- shop ---------------------------------------------- */
  {
    id: 'lucky-penny', name: 'Lucky Penny', desc: 'COINS DROP MORE OFTEN',
    flavor: 'heads up, on the floor of a dungeon.',
    pool: 'shop', color: '#f0c53c', price: 7,
    apply: function (p) { p.coinLuck += 1; p.luck += 0.5; },
    draw: function (c, x, y, s) { drawCoin(c, x, y, s * .4, 0); }
  },
  {
    id: 'bomb-bag', name: 'Bomb Bag', desc: '+4 BOMBS, BIGGER BLAST',
    flavor: 'the strap is the only part that is safe.',
    pool: 'shop', color: '#8a7f6a', price: 9,
    apply: function (p) { p.bombs += 4; p.bombPower += 0.35; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#8a7f6a'; roundRect(c, x - s * .32, y - s * .18, s * .64, s * .46, s * .1); c.fill();
      fillOrb(c, x - s * .1, y - s * .26, s * .15, '#2d2a35');
      fillOrb(c, x + s * .14, y - s * .22, s * .13, '#2d2a35');
    }
  },
  {
    id: 'pocket-pistol', name: 'Pocket Pistol', desc: '+1 TEAR, FIRE RATE UP',
    flavor: 'no licence. no questions. no refunds.',
    pool: 'shop', color: '#6e6a78', price: 12,
    apply: function (p) { p.shots += 1; p.fireRate += 0.3; p.damage -= 0.4; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#6e6a78'; c.fillRect(x - s * .3, y - s * .14, s * .56, s * .17);
      c.fillRect(x - s * .22, y, s * .14, s * .32);
      c.fillStyle = '#44404e'; c.fillRect(x + s * .18, y - s * .1, s * .14, s * .1);
    }
  },
  {
    id: 'boxing-glove', name: 'Boxing Glove', desc: 'MASSIVE KNOCKBACK',
    flavor: 'sold as a pair. you only got one.',
    pool: 'shop', color: '#d0404a', price: 8,
    apply: function (p) { p.fx.knock += 3; p.damage += 0.6; },
    draw: function (c, x, y, s) {
      fillOrb(c, x, y - s * .04, s * .34, '#d0404a');
      c.fillStyle = '#9c2a33'; roundRect(c, x - s * .2, y + s * .2, s * .4, s * .18, s * .07); c.fill();
    }
  },
  {
    id: 'sticky-fingers', name: 'Sticky Fingers', desc: 'CRIMES DRAW LESS HEAT',
    flavor: 'the shopkeeper is watching you read this.',
    pool: 'shop', color: '#c8a0d8', price: 10,
    apply: function (p) { p.heatResist += 1; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#e8c8a0';
      for (let i = 0; i < 4; i++) c.fillRect(x - s * .26 + i * s * .14, y - s * .34 + (i === 0 ? s * .1 : 0), s * .1, s * .4);
      c.fillStyle = '#c8a0d8'; c.beginPath(); c.ellipse(x, y + s * .22, s * .3, s * .16, 0, 0, 6.3); c.fill();
    }
  },

  /* ---------------- boss drops ---------------------------------------- */
  {
    id: 'wasp-diadem', name: 'Wasp Diadem', desc: 'A FLY FIGHTS FOR YOU',
    flavor: 'they picked you. you may not decline.',
    pool: 'boss', color: '#3d3a46',
    apply: function (p) { p.familiars.push({ type: 'fly', a: Math.random() * 6.3 }); },
    draw: function (c, x, y, s) {
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1;
        fillCircle(c, x + Math.cos(a) * s * .28, y + Math.sin(a) * s * .22 - s * .1, s * .1, '#3d3a46');
      }
      c.strokeStyle = '#f0c53c'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(x - s * .3, y + s * .3); c.lineTo(x - s * .18, y + s * .06);
      c.lineTo(x, y + s * .26); c.lineTo(x + s * .18, y + s * .06); c.lineTo(x + s * .3, y + s * .3); c.stroke();
    }
  },
  {
    id: 'heart-container', name: 'Heart Container', desc: '+1 MAX HEART, FULL HEAL',
    flavor: 'somebody was keeping it warm.',
    pool: 'boss', color: '#e8404a',
    apply: function (p) { p.maxHealth += 2; p.health = p.maxHealth; },
    draw: function (c, x, y, s) { drawHeart(c, x, y - s * .4, s * .8, 1); }
  },
  {
    id: 'scorpion-tail', name: 'Scorpion Tail', desc: 'POISON + DAMAGE UP',
    flavor: 'it curls toward whatever you look at.',
    pool: 'boss', color: '#c8a030',
    apply: function (p) { p.fx.poison = 1; p.damage += 1.4; },
    draw: function (c, x, y, s) {
      c.strokeStyle = '#c8a030'; c.lineWidth = s * .13; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - s * .32, y + s * .3); c.quadraticCurveTo(x + s * .3, y + s * .28, x + s * .22, y - s * .22); c.stroke();
      c.fillStyle = '#2a2430'; c.beginPath(); c.moveTo(x + s * .22, y - s * .4); c.lineTo(x + s * .34, y - s * .16); c.lineTo(x + s * .1, y - s * .16); c.closePath(); c.fill();
    }
  },
  {
    id: 'mothers-locket', name: "Mother's Locket", desc: 'HP UP + SPEED UP',
    flavor: 'the photo inside has been scratched out.',
    pool: 'boss', color: '#d8b43c',
    apply: function (p) { p.maxHealth += 2; p.heal(2); p.speed += 24; },
    draw: function (c, x, y, s) {
      c.strokeStyle = '#d8b43c'; c.lineWidth = 2.4;
      c.beginPath(); c.arc(x, y - s * .1, s * .3, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
      fillOrb(c, x, y + s * .16, s * .24, '#d8b43c');
      fillCircle(c, x, y + s * .16, s * .1, '#6a5410');
    }
  },

  /* ---------------- devil: pay in flesh -------------------------------- */
  {
    id: 'pact-of-teeth', name: 'Pact of Teeth', desc: 'HUGE DAMAGE UP',
    flavor: 'signed with the only pen available.',
    pool: 'devil', color: '#c0303c', cost: 2,
    apply: function (p) { p.damage += 4.2; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#efe6d6';
      for (let i = 0; i < 5; i++) {
        c.beginPath(); c.moveTo(x - s * .3 + i * s * .15, y - s * .2);
        c.lineTo(x - s * .23 + i * s * .15, y + s * .24); c.lineTo(x - s * .16 + i * s * .15, y - s * .2); c.closePath(); c.fill();
      }
      c.fillStyle = '#c0303c'; c.fillRect(x - s * .34, y - s * .3, s * .68, s * .11);
    }
  },
  {
    id: 'blackened-heart', name: 'Blackened Heart', desc: 'SEEKING TEARS + DAMAGE',
    flavor: 'it beats when something nearby dies.',
    pool: 'devil', color: '#2a2030', cost: 2,
    apply: function (p) { p.fx.homing += 0.7; p.damage += 1.8; },
    draw: function (c, x, y, s) {
      drawHeart(c, x, y - s * .4, s * .8, 1, '#2a2030', '#141018');
      fillCircle(c, x, y - s * .02, s * .09, '#c0303c');
    }
  },
  {
    id: 'cinder-lance', name: 'Cinder Lance', desc: 'EVERY 5TH SHOT IS A BEAM',
    flavor: 'hold it and your teeth hum.',
    pool: 'devil', color: '#e03040', cost: 2,
    apply: function (p) { p.brimstone += 1; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#e03040';
      c.beginPath(); c.moveTo(x, y - s * .42); c.lineTo(x + s * .2, y); c.lineTo(x, y + s * .42); c.lineTo(x - s * .2, y); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,200,200,.6)';
      c.beginPath(); c.moveTo(x, y - s * .42); c.lineTo(x + s * .08, y); c.lineTo(x, y + s * .42); c.closePath(); c.fill();
    }
  },
  {
    id: 'sulphur-lung', name: 'Sulphur Lung', desc: 'TEARS EXPLODE, BIG',
    flavor: 'breathe out. everything near you leaves.',
    pool: 'devil', color: '#ffae3c', cost: 2,
    apply: function (p) { p.fx.explosive = 1; p.bombPower += 0.3; p.damage += 0.8; },
    draw: function (c, x, y, s) {
      fillOrb(c, x - s * .14, y + s * .06, s * .24, '#d08a3c');
      fillOrb(c, x + s * .14, y + s * .06, s * .24, '#d08a3c');
      c.fillStyle = '#ffae3c'; c.fillRect(x - s * .04, y - s * .4, s * .08, s * .3);
    }
  },
  {
    id: 'horned-crown', name: 'Horned Crown', desc: 'BURNING AURA + SPEED',
    flavor: 'heavy, and it fits perfectly.',
    pool: 'devil', color: '#a03040', cost: 2,
    apply: function (p) { p.aura += 1; p.speed += 30; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#a03040';
      c.beginPath(); c.moveTo(x - s * .34, y + s * .26); c.lineTo(x - s * .34, y - s * .1);
      c.lineTo(x - s * .12, y + s * .06); c.lineTo(x, y - s * .3); c.lineTo(x + s * .12, y + s * .06);
      c.lineTo(x + s * .34, y - s * .1); c.lineTo(x + s * .34, y + s * .26); c.closePath(); c.fill();
      fillCircle(c, x, y + s * .14, s * .07, '#ffd27a');
    }
  },
  {
    id: 'gluttons-tooth', name: "Glutton's Tooth", desc: 'KILLS SOMETIMES HEAL YOU',
    flavor: 'chews on its own.',
    pool: 'devil', color: '#e8dcc0', cost: 2,
    apply: function (p) { p.lifesteal += 0.09; p.damage += 0.8; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#e8dcc0';
      c.beginPath(); c.moveTo(x - s * .22, y - s * .3); c.lineTo(x + s * .22, y - s * .3);
      c.lineTo(x + s * .06, y + s * .4); c.lineTo(x - s * .06, y + s * .4); c.closePath(); c.fill();
      c.fillStyle = '#a03040'; c.fillRect(x - s * .22, y - s * .34, s * .44, s * .09);
    }
  },

  /* ---------------- angel: free, and better ---------------------------- */
  {
    id: 'reliquary-heart', name: 'Reliquary Heart', desc: 'SEEKING TEARS, BIG DAMAGE, FULL HEAL',
    flavor: 'it beats for you whether you want it or not.',
    pool: 'angel', color: '#ffd9e0',
    apply: function (p) { p.fx.homing += 1.1; p.damage += 2.6; p.tearSize += 0.25; p.health = p.maxHealth; },
    draw: function (c, x, y, s) {
      c.save(); c.shadowColor = '#ffe9a0'; c.shadowBlur = s * .5;
      drawHeart(c, x, y - s * .38, s * .78, 1, '#ff6a7a');
      c.restore();
      c.strokeStyle = '#ffe9a0'; c.lineWidth = 2.5;
      c.beginPath(); c.ellipse(x, y - s * .46, s * .3, s * .1, 0, 0, 6.3); c.stroke();
    }
  },
  {
    id: 'halo', name: 'Halo', desc: 'A SHIELD BLOCKS ONE HIT PER ROOM',
    flavor: 'floats about an inch above the guilt.',
    pool: 'angel', color: '#ffe9a0',
    apply: function (p) { p.shieldMax += 1; },
    draw: function (c, x, y, s) {
      c.save(); c.shadowColor = '#ffe9a0'; c.shadowBlur = s * .6;
      c.strokeStyle = '#ffe9a0'; c.lineWidth = s * .12;
      c.beginPath(); c.ellipse(x, y, s * .34, s * .13, 0, 0, 6.3); c.stroke();
      c.restore();
    }
  },
  {
    id: 'seraph-feather', name: 'Seraph Feather', desc: 'SPEED UP + TEARS PHASE',
    flavor: 'moulted. still warm. do not ask from what.',
    pool: 'angel', color: '#f4f8ff',
    apply: function (p) { p.speed += 44; p.fx.spectral = 1; p.fx.pierce = 1; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#f4f8ff';
      c.beginPath(); c.ellipse(x, y, s * .14, s * .42, .25, 0, 6.3); c.fill();
      c.strokeStyle = '#c8d4e8'; c.lineWidth = 1.4;
      for (let i = -3; i <= 3; i++) {
        c.beginPath(); c.moveTo(x + i * s * .02, y + i * s * .1);
        c.lineTo(x + s * .16 * (i % 2 ? 1 : -1), y + i * s * .1 + s * .06); c.stroke();
      }
    }
  },
  {
    id: 'aureole', name: 'Aureole', desc: 'TEARS CARRY A DAMAGING AURA',
    flavor: 'everything near your tears regrets being near your tears.',
    pool: 'angel', color: '#fff3c0',
    apply: function (p) { p.tearAura += 1; p.damage += 1.2; },
    draw: function (c, x, y, s) {
      c.save(); c.shadowColor = '#fff3c0'; c.shadowBlur = s * .7;
      fillCircle(c, x, y, s * .22, '#fff8d8');
      c.restore();
      strokeCircle(c, x, y, s * .38, 'rgba(255,243,192,.55)', 2.5);
    }
  },
  {
    id: 'guardian-cherub', name: 'Guardian Cherub', desc: 'A CHERUB ORBITS AND SHOOTS',
    flavor: 'it does not speak. it does not blink. it is helping.',
    pool: 'angel', color: '#ffe9a0',
    apply: function (p) { p.familiars.push({ type: 'cherub', a: Math.random() * 6.3 }); },
    draw: function (c, x, y, s) {
      fillOrb(c, x, y, s * .26, '#ffe6c8');
      c.fillStyle = 'rgba(255,255,255,.85)';
      c.beginPath(); c.ellipse(x - s * .3, y - s * .06, s * .16, s * .1, -.4, 0, 6.3); c.fill();
      c.beginPath(); c.ellipse(x + s * .3, y - s * .06, s * .16, s * .1, .4, 0, 6.3); c.fill();
      strokeCircle(c, x, y - s * .34, s * .14, '#ffe9a0', 2);
    }
  },
  {
    id: 'second-breath', name: 'Second Breath', desc: 'SURVIVE ONE DEATH',
    flavor: 'you get up. nobody claps.',
    pool: 'angel', color: '#cfe8ff',
    apply: function (p) { p.revive += 1; },
    draw: function (c, x, y, s) {
      c.strokeStyle = '#cfe8ff'; c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.arc(x, y, s * .3, .6, 5.3); c.stroke();
      c.fillStyle = '#cfe8ff';
      c.beginPath(); c.moveTo(x + s * .3, y - s * .3); c.lineTo(x + s * .38, y + s * .02); c.lineTo(x + s * .08, y - s * .14); c.closePath(); c.fill();
    }
  },

  /* ---------------- secret rooms --------------------------------------- */
  {
    id: 'dusty-map', name: 'Dusty Map', desc: 'REVEALS THE WHOLE FLOOR',
    flavor: 'somebody else drew it. they did not get out.',
    pool: 'secret', color: '#d8c89a',
    apply: function (p, game) { p.hasMap = true; if (game && game.floor) game.floor.list.forEach(function (r) { r.mapped = true; }); },
    draw: function (c, x, y, s) {
      c.fillStyle = '#e4d6a8'; roundRect(c, x - s * .34, y - s * .26, s * .68, s * .52, s * .04); c.fill();
      c.strokeStyle = '#8a7a4a'; c.lineWidth = 1.5;
      c.strokeRect(x - s * .22, y - s * .14, s * .18, s * .14); c.strokeRect(x + s * .02, y - s * .02, s * .2, s * .16);
      c.fillStyle = '#c03040'; c.font = 'bold ' + (s * .22) + 'px "Courier New",monospace'; c.textAlign = 'center';
      c.fillText('X', x + s * .2, y + s * .2);
    }
  },
  {
    id: 'bloody-shiv', name: 'Bloody Shiv', desc: 'DAMAGE UP, CRIMES COST LESS',
    flavor: 'whoever had it last stopped needing it.',
    pool: 'secret', color: '#b04a4a',
    apply: function (p) { p.damage += 2.0; p.heatResist += 1; },
    draw: function (c, x, y, s) {
      c.fillStyle = '#d6dbe6';
      c.beginPath(); c.moveTo(x - s * .04, y - s * .4); c.lineTo(x + s * .1, y - s * .3);
      c.lineTo(x + s * .04, y + s * .12); c.lineTo(x - s * .06, y + s * .12); c.closePath(); c.fill();
      c.fillStyle = '#6a4a3a'; roundRect(c, x - s * .1, y + s * .1, s * .2, s * .28, s * .05); c.fill();
      c.fillStyle = 'rgba(176,74,74,.8)'; c.fillRect(x - s * .04, y - s * .34, s * .07, s * .3);
    }
  },
  {
    id: 'piggy-bank', name: 'Piggy Bank', desc: '+10 COINS, COIN LUCK UP',
    flavor: 'it was already broken when you found it.',
    pool: 'secret', color: '#f0a0b8',
    apply: function (p) { p.coins += 10; p.coinLuck += 1; },
    draw: function (c, x, y, s) {
      fillOrb(c, x, y + s * .04, s * .32, '#f0a0b8');
      fillCircle(c, x + s * .3, y + s * .04, s * .11, '#e88aa6');
      c.fillStyle = '#2a2430'; c.fillRect(x - s * .1, y - s * .22, s * .2, s * .05);
      fillCircle(c, x + s * .34, y + s * .02, s * .03, '#2a2430');
    }
  }
];

const ITEMS_BY_ID = {};
ITEMS.forEach(function (it) { ITEMS_BY_ID[it.id] = it; });

/* Pick an item from a pool the player doesn't already own. */
function pickItem(owned, pool) {
  const want = pool || 'treasure';
  let candidates = ITEMS.filter(function (it) {
    return it.pool === want && !owned.some(function (o) { return o.id === it.id; });
  });
  if (!candidates.length) {
    candidates = ITEMS.filter(function (it) {
      return !owned.some(function (o) { return o.id === it.id; });
    });
  }
  if (!candidates.length) candidates = ITEMS;
  return choice(candidates);
}
