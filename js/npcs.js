/* =========================================================================
   npcs.js -- the people down here who aren't trying to kill you.

   Owen and Michael loiter in the starting room and will talk at you if
   you stand near them. The Shopkeeper runs the shop and watches your
   hands. None of them block a room from clearing.
   ========================================================================= */

function wrapLines(ctx, text, maxWidth, font) {
  ctx.font = font;
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + ' ' + words[i] : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = words[i];
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

const NPC_LINES = {
  owen: [
    "doors stay shut while anything in here is still breathing.",
    "shoot a wall that feels too close to something. rooms hide behind rooms.",
    "spikes go in and out on a count. watch them once before you walk.",
    "i had a shield once. it broke on the third floor. so did i.",
    "if you meet somebody down here who isn't trying to kill you: leave them be.",
    "the red door takes a heart container. i paid twice. look at me.",
    "michael says hello. michael says a great many things.",
    "bombs are for rocks, crowds, and regret."
  ],
  michael: [
    "owen's never been past the caves. ask him about the caves.",
    "coins are for the shop. the shop is for coins. it's a whole system.",
    "you can take something without paying. i'm not saying you should.",
    "the shopkeeper counts everything twice. then once more, at you.",
    "if stars start showing up in the corner, stop doing whatever you just did.",
    "the police don't care who started it. i asked.",
    "i'd come with you, but somebody has to hold this exact spot.",
    "there's a trapdoor after the boss. take the item first. everyone forgets."
  ],
  shopkeeper: [
    "three things. that's the whole stock.",
    "touch it with coins, or don't touch it.",
    "i watch the shift key. i watch everything.",
    "no refunds, no returns, no exceptions, no.",
    "last one who stole from me is still out there. somewhere. in pieces."
  ]
};

class NPC {
  constructor(x, y, who) {
    this.x = x; this.y = y;
    this.r = 16;
    this.who = who;
    this.name = who === 'owen' ? 'OWEN' : (who === 'michael' ? 'MICHAEL' : 'SHOPKEEPER');
    this.lines = NPC_LINES[who] || ['...'];
    this.lineIdx = Math.floor(Math.random() * this.lines.length);
    this.talking = false;
    this.typed = 0;
    this.cooldown = 0;
    this.bob = Math.random() * 6.28;
    this.wander = rand(1, 3);
    this.homeX = x; this.homeY = y;
    this.vx = 0; this.vy = 0;
  }

  update(dt, room, game) {
    this.bob += dt * 2.2;
    const p = game.player;
    const near = dist(this.x, this.y, p.x, p.y) < 92;

    if (near && !this.talking && this.cooldown <= 0) {
      this.talking = true;
      this.typed = 0;
    } else if (!near && this.talking) {
      this.talking = false;
      this.cooldown = 0.4;
      this.lineIdx = (this.lineIdx + 1) % this.lines.length;
    }
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.talking) this.typed += dt * 34;

    /* shuffle about a bit, but stay near their spot */
    if (this.who !== 'shopkeeper') {
      this.wander -= dt;
      if (this.wander <= 0) {
        this.wander = rand(1.5, 4);
        const a = Math.random() * 6.28;
        this.vx = Math.cos(a) * 26; this.vy = Math.sin(a) * 26;
        if (chance(0.45)) { this.vx = this.vy = 0; }
      }
      if (dist(this.x, this.y, this.homeX, this.homeY) > 56) {
        const n = normalizeTo(this.x, this.y, this.homeX, this.homeY);
        this.vx = n.x * 30; this.vy = n.y * 30;
      }
      this.x += this.vx * dt; this.y += this.vy * dt;
      const solids = room.getBlockers();
      for (let i = 0; i < solids.length; i++) resolveCircleRect(this, solids[i]);
    }
  }

  draw(ctx, game) {
    const bob = Math.sin(this.bob) * 2;
    dropShadow(ctx, this.x, this.y + 17, 13, 5.5, 0.32);

    if (this.who === 'owen') {
      /* tall, thin, bucket hat, perpetually tired */
      ctx.fillStyle = '#4a6a58';
      roundRect(ctx, this.x - 9, this.y - 2 + bob, 18, 22, 5); ctx.fill();
      fillOrb(ctx, this.x, this.y - 14 + bob, 12, '#e8c8a0');
      ctx.fillStyle = '#6a5a3a';
      ctx.beginPath(); ctx.ellipse(this.x, this.y - 21 + bob, 15, 5, 0, 0, 6.3); ctx.fill();
      ctx.beginPath(); ctx.ellipse(this.x, this.y - 25 + bob, 9, 6, 0, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = '#2a2230'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(this.x - 7, this.y - 14 + bob); ctx.lineTo(this.x - 2, this.y - 14 + bob);
      ctx.moveTo(this.x + 2, this.y - 14 + bob); ctx.lineTo(this.x + 7, this.y - 14 + bob);
      ctx.stroke();
    } else if (this.who === 'michael') {
      /* short, round, enormous glasses */
      ctx.fillStyle = '#8a5a6a';
      roundRect(ctx, this.x - 12, this.y + bob, 24, 19, 8); ctx.fill();
      fillOrb(ctx, this.x, this.y - 11 + bob, 13, '#f0d0b0');
      ctx.strokeStyle = '#2a2230'; ctx.lineWidth = 2;
      strokeCircle(ctx, this.x - 5, this.y - 12 + bob, 5, '#2a2230', 2);
      strokeCircle(ctx, this.x + 5, this.y - 12 + bob, 5, '#2a2230', 2);
      ctx.beginPath(); ctx.moveTo(this.x - 1, this.y - 12 + bob); ctx.lineTo(this.x + 1, this.y - 12 + bob); ctx.stroke();
      fillCircle(ctx, this.x - 5, this.y - 12 + bob, 2, '#2a2230');
      fillCircle(ctx, this.x + 5, this.y - 12 + bob, 2, '#2a2230');
      ctx.fillStyle = '#3a2a2a';
      ctx.beginPath(); ctx.ellipse(this.x, this.y - 20 + bob, 11, 5, 0, Math.PI, 0); ctx.fill();
    } else {
      /* shopkeeper: broad, apron, never stops counting */
      ctx.fillStyle = '#6a5a4a';
      roundRect(ctx, this.x - 16, this.y - 4 + bob, 32, 26, 7); ctx.fill();
      ctx.fillStyle = '#c8b89a';
      roundRect(ctx, this.x - 9, this.y + 2 + bob, 18, 18, 3); ctx.fill();
      fillOrb(ctx, this.x, this.y - 16 + bob, 14, '#e8c8a0');
      ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(this.x - 9, this.y - 21 + bob); ctx.lineTo(this.x - 2, this.y - 19 + bob);
      ctx.moveTo(this.x + 9, this.y - 21 + bob); ctx.lineTo(this.x + 2, this.y - 19 + bob);
      ctx.stroke();
      fillCircle(ctx, this.x - 5, this.y - 14 + bob, 2.4, '#2a2230');
      fillCircle(ctx, this.x + 5, this.y - 14 + bob, 2.4, '#2a2230');
      drawCoin(ctx, this.x + 18, this.y + 2 + bob, 6, game.time * 3);
    }

    /* name plate */
    drawText(ctx, this.name, this.x, this.y + 32, {
      font: 'bold 11px "Courier New", monospace',
      color: 'rgba(240,230,210,0.65)', align: 'center'
    });

    if (!this.talking) {
      /* a quiet prompt so you know they have something to say */
      const a = 0.35 + Math.sin(this.bob * 1.6) * 0.2;
      drawText(ctx, '...', this.x, this.y - 34 + bob, {
        font: 'bold 16px "Courier New", monospace',
        color: 'rgba(255,240,200,' + a + ')', align: 'center'
      });
      return;
    }

    /* speech bubble */
    const full = this.lines[this.lineIdx];
    const shown = full.slice(0, Math.floor(this.typed));
    const font = '14px "Courier New", monospace';
    const lines = wrapLines(ctx, full, 230, font);
    const w = 250, h = 16 + lines.length * 18;
    let bx = this.x - w / 2;
    bx = clamp(bx, TILE + 6, ROOM_W - TILE - w - 6);
    const by = this.y - 44 - h;

    ctx.save();
    ctx.fillStyle = 'rgba(16,13,20,0.92)';
    roundRect(ctx, bx, by, w, h, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,200,0.35)'; ctx.lineWidth = 2;
    roundRect(ctx, bx, by, w, h, 8); ctx.stroke();
    ctx.fillStyle = 'rgba(16,13,20,0.92)';
    ctx.beginPath();
    ctx.moveTo(this.x - 7, by + h); ctx.lineTo(this.x + 7, by + h);
    ctx.lineTo(this.x, by + h + 11); ctx.closePath(); ctx.fill();

    /* re-wrap the typed prefix so letters appear in place */
    let used = 0;
    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i];
      const visible = clamp(shown.length - used, 0, lineText.length);
      used += lineText.length + 1;
      drawText(ctx, lineText.slice(0, visible), bx + 12, by + 22 + i * 18, {
        font: font, color: '#efe4d2', shadow: false
      });
    }
    ctx.restore();
    Renderer.addLight(this.x, this.y - 10, 150, '#ffe2b0', 0.4);
  }
}
