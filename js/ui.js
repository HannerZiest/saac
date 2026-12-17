/* =========================================================================
   ui.js -- HUD, minimap, wanted stars, boss bars, toasts and the
   full-screen states. Everything here draws in canvas space.
   ========================================================================= */

const UI = {

  /* ---- top strip -------------------------------------------------------- */
  drawHUD: function (ctx, game) {
    const p = game.player;

    const g = ctx.createLinearGradient(0, 0, 0, HUD_H);
    g.addColorStop(0, '#191521');
    g.addColorStop(1, '#100d16');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CANVAS_W, HUD_H);
    ctx.fillStyle = '#2b2534';
    ctx.fillRect(0, HUD_H - 3, CANVAS_W, 3);

    /* hearts */
    const hearts = Math.ceil(p.maxHealth / 2);
    const souls = Math.ceil(p.soulHearts / 2);
    let slot = 0;
    for (let i = 0; i < hearts && slot < 12; i++, slot++) {
      const col = slot % 6, row = Math.floor(slot / 6);
      const remaining = p.health - i * 2;
      const fill = remaining >= 2 ? 1 : (remaining === 1 ? 0.5 : 0);
      drawHeart(ctx, 22 + col * 26, 5 + row * 27, 21, fill);
    }
    /* soul hearts sit to the right of the red ones, in blue */
    for (let i = 0; i < souls && slot < 12; i++, slot++) {
      const col = slot % 6, row = Math.floor(slot / 6);
      const remaining = p.soulHearts - i * 2;
      const fill = remaining >= 2 ? 1 : (remaining === 1 ? 0.5 : 0);
      drawHeart(ctx, 22 + col * 26, 5 + row * 27, 21, fill, '#7fa8f0');
    }

    /* coins + bombs */
    drawCoin(ctx, 186, 18, 9, game.time * 2);
    drawText(ctx, String(p.coins), 200, 24, {
      font: 'bold 16px "Courier New", monospace', color: '#ffe79a'
    });
    fillOrb(ctx, 186, 44, 9, '#2d2a35');
    ctx.strokeStyle = '#b6a98f'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(189, 36); ctx.quadraticCurveTo(195, 31, 191, 28); ctx.stroke();
    drawText(ctx, String(p.bombs), 200, 50, {
      font: 'bold 16px "Courier New", monospace', color: '#e8e2d2'
    });

    /* stats */
    const sf = '12px "Courier New", monospace';
    drawText(ctx, 'DMG  ' + p.damage.toFixed(1), 246, 20, { font: sf, color: '#d8c9a8' });
    drawText(ctx, 'RATE ' + p.fireRate.toFixed(1), 246, 36, { font: sf, color: '#c9a8d8' });
    drawText(ctx, 'SPD  ' + Math.round(p.speed), 246, 52, { font: sf, color: '#a8d8c9' });
    drawText(ctx, 'RANGE ' + Math.round(p.tearLife * p.shotSpeed), 340, 20, { font: sf, color: '#a8bcd8' });
    drawText(ctx, 'SHOTS ' + p.shots, 340, 36, { font: sf, color: '#d8b8a8' });
    drawText(ctx, 'LUCK  ' + p.luck.toFixed(1), 340, 52, { font: sf, color: '#b8d8a8' });

    /* floor name */
    drawText(ctx, game.theme.name, 560, 22, {
      font: 'bold 15px "Courier New", monospace', color: '#f0e6d2', align: 'center'
    });
    drawText(ctx, 'FLOOR ' + game.floorNum + '   ROOMS ' + game.floor.clearedCount() + '/' + game.floor.list.length,
      560, 40, { font: '12px "Courier New", monospace', color: '#8d8496', align: 'center' });
    const roomName = game.roomLabel();
    if (roomName) {
      drawText(ctx, roomName, 560, 56, {
        font: 'bold 11px "Courier New", monospace', color: '#c0a8e0', align: 'center'
      });
    }

    /* items */
    let ix = 680;
    for (let i = 0; i < p.items.length && i < 9; i++) {
      p.items[i].draw(ctx, ix, 18, 22);
      ix += 26;
      if (ix > CANVAS_W - 190) { ix = 680; }
    }

    this.drawWanted(ctx, game);
  },

  /* ---- wanted stars, top right ----------------------------------------- */
  drawWanted: function (ctx, game) {
    const w = game.wanted;
    const x0 = CANVAS_W - 152, y = 20;
    for (let i = 0; i < WANTED_MAX; i++) {
      const lit = i < w.stars;
      const x = x0 + i * 29;
      const flash = lit && w.flash > 0 && Math.floor(game.time * 9) % 2 === 0;
      ctx.save();
      if (lit) {
        ctx.shadowColor = '#ffd24a';
        ctx.shadowBlur = flash ? 18 : 9;
      }
      star(ctx, x, y, 11, 4.8, 5, 0);
      ctx.fillStyle = lit ? (flash ? '#fff6c0' : '#ffd24a') : 'rgba(255,255,255,0.09)';
      ctx.fill();
      ctx.strokeStyle = lit ? '#8a6a10' : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
    if (w.stars > 0) {
      drawText(ctx, 'WANTED', CANVAS_W - 82, 46, {
        font: 'bold 11px "Courier New", monospace', color: '#ffd24a', align: 'center'
      });
    }
  },

  /* ---- minimap ---------------------------------------------------------- */
  drawMinimap: function (ctx, game) {
    const floor = game.floor;
    const b = floor.bounds();
    const cw = 17, ch = 12, gap = 3, pad = 8;
    const cols = b.maxX - b.minX + 1, rows = b.maxY - b.minY + 1;
    const w = cols * (cw + gap) - gap + pad * 2;
    const h = rows * (ch + gap) - gap + pad * 2;
    const x0 = CANVAS_W - w - 14, y0 = HUD_H + 14;

    ctx.save();
    ctx.fillStyle = 'rgba(10,9,13,0.74)';
    roundRect(ctx, x0, y0, w, h, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 2;
    roundRect(ctx, x0, y0, w, h, 6); ctx.stroke();

    for (let i = 0; i < floor.list.length; i++) {
      const r = floor.list[i];
      if (r.type === ROOM_SECRET && !r.discovered && !r.mapped &&
          !game.player.findsSecrets) continue;

      let known = r.visited || r.mapped;
      if (!known) {
        for (let d = 0; d < 4; d++) {
          if (!r.doors[d] || r.doorSecret[d]) continue;
          const n = floor.at(r.gx + DIRS[d].dx, r.gy + DIRS[d].dy);
          if (n && n.visited) { known = true; break; }
        }
      }
      if (!known) continue;

      const x = x0 + pad + (r.gx - b.minX) * (cw + gap);
      const y = y0 + pad + (r.gy - b.minY) * (ch + gap);
      const current = (r === game.room);

      let fill = r.visited ? '#6f6880' : '#33303c';
      if (current) fill = '#f2ecdc';
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, cw, ch);

      const dot = function (color) { fillCircle(ctx, x + cw / 2, y + ch / 2, 3.4, color); };
      if (r.type === ROOM_BOSS) dot(current ? '#a01f2c' : '#e04a58');
      else if (r.type === ROOM_TREASURE) dot(current ? '#9a7c17' : '#f0c53c');
      else if (r.type === ROOM_SHOP) dot(current ? '#4a6a1a' : '#9cd84a');
      else if (r.type === ROOM_SECRET) dot(current ? '#5a3a7a' : '#b47aff');
      else if (r.type === ROOM_DEVIL) dot('#e03040');
      else if (r.type === ROOM_ANGEL) dot('#ffe9a0');
      else if (r.type === ROOM_START && !current) {
        ctx.fillStyle = '#c9c2d6';
        ctx.fillRect(x + cw / 2 - 2, y + ch / 2 - 2, 4, 4);
      }

      if (current) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
        ctx.strokeRect(x - 1, y - 1, cw + 2, ch + 2);
      }
    }
    ctx.restore();
  },

  /* ---- boss health ------------------------------------------------------ */
  drawBossBar: function (ctx, bosses) {
    let hp = 0, max = 0;
    for (let i = 0; i < bosses.length; i++) { hp += bosses[i].hp; max += bosses[i].maxHp; }
    const w = 470, h = 17;
    const x = (CANVAS_W - w) / 2, y = CANVAS_H - 34;
    const pct = clamp(hp / max, 0, 1);

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    roundRect(ctx, x - 5, y - 5, w + 10, h + 10, 6); ctx.fill();
    ctx.fillStyle = '#2a1418';
    ctx.fillRect(x, y, w, h);
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#ff5f6e'); g.addColorStop(1, '#8e1c28');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w * pct, h);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x, y, w * pct, 4);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    drawText(ctx, bosses[0].title || bosses[0].name, CANVAS_W / 2, y - 9, {
      font: 'bold 14px "Courier New", monospace', color: '#f0d8d8', align: 'center'
    });
    ctx.restore();
  },

  drawToast: function (ctx, toast) {
    const t = clamp(toast.t / 0.3, 0, 1) * clamp(toast.life / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = t;
    const y = CANVAS_H - 96;
    ctx.fillStyle = 'rgba(8,7,11,0.86)';
    roundRect(ctx, CANVAS_W / 2 - 230, y - 36, 460, 62, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,180,0.3)'; ctx.lineWidth = 2;
    roundRect(ctx, CANVAS_W / 2 - 230, y - 36, 460, 62, 8); ctx.stroke();
    drawText(ctx, toast.name, CANVAS_W / 2, y - 11, {
      font: 'bold 18px "Courier New", monospace', color: '#f6ecd8', align: 'center'
    });
    drawText(ctx, toast.desc, CANVAS_W / 2, y + 10, {
      font: '14px "Courier New", monospace', color: '#b7aec4', align: 'center'
    });
    if (toast.flavor) {
      drawText(ctx, '"' + toast.flavor + '"', CANVAS_W / 2, y + 26, {
        font: 'italic 12px Georgia, serif', color: '#7e7688', align: 'center'
      });
    }
    ctx.restore();
  },

  /* ---- floor / boss title cards ----------------------------------------- */
  /* Darken the whole canvas behind a full-screen panel. */
  dim: function (ctx, alpha) {
    ctx.fillStyle = 'rgba(5,4,8,' + alpha + ')';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    const g = ctx.createRadialGradient(CANVAS_W / 2, CANVAS_H / 2, 60,
      CANVAS_W / 2, CANVAS_H / 2, CANVAS_W * 0.7);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  },

  /* A title card that sits high in the room and fades out at both ends, so it
     reads as a caption rather than a shutter dropped over the fight. */
  drawBanner: function (ctx, banner) {
    const a = clamp(banner.t, 0, 1) * clamp(banner.life, 0, 1);
    const color = banner.color || '#e8404a';
    const cy = HUD_H + 104;
    const h = 42;

    ctx.save();
    ctx.globalAlpha = a;

    const back = ctx.createLinearGradient(0, 0, CANVAS_W, 0);
    back.addColorStop(0, 'rgba(6,5,9,0)');
    back.addColorStop(0.2, 'rgba(6,5,9,0.62)');
    back.addColorStop(0.8, 'rgba(6,5,9,0.62)');
    back.addColorStop(1, 'rgba(6,5,9,0)');
    ctx.fillStyle = back;
    ctx.fillRect(0, cy - h, CANVAS_W, h * 2);

    const rule = ctx.createLinearGradient(0, 0, CANVAS_W, 0);
    rule.addColorStop(0, rgba(color, 0));
    rule.addColorStop(0.5, rgba(color, 0.65));
    rule.addColorStop(1, rgba(color, 0));
    ctx.strokeStyle = rule;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, cy - h); ctx.lineTo(CANVAS_W, cy - h);
    ctx.moveTo(0, cy + h); ctx.lineTo(CANVAS_W, cy + h);
    ctx.stroke();

    drawText(ctx, banner.title, CANVAS_W / 2, cy + 2, {
      font: 'bold 34px "Courier New", monospace',
      color: color, align: 'center', glow: color
    });
    if (banner.sub) {
      drawText(ctx, banner.sub, CANVAS_W / 2, cy + 26, {
        font: 'italic 14px Georgia, serif', color: '#b7aec4', align: 'center'
      });
    }
    ctx.restore();
  },

  drawTitle: function (ctx, game) {
    const t = game.time;
    ctx.fillStyle = '#0d0b10';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    for (let i = 0; i < 40; i++) {
      const x = ((i * 137 + t * (18 + (i % 5) * 7)) % (CANVAS_W + 60)) - 30;
      const y = (i * 71 % CANVAS_H);
      ctx.globalAlpha = 0.08 + (i % 4) * 0.03;
      fillCircle(ctx, x, y, 5 + (i % 3) * 3, i % 3 === 0 ? '#e8404a' : '#7fd4f0');
    }
    ctx.globalAlpha = 1;

    const bob = Math.sin(t * 2) * 3;
    drawText(ctx, 'A DESCENT IN SIX FLOORS', CANVAS_W / 2, 64 + bob, {
      font: 'bold 18px "Courier New", monospace', color: '#b7aec4', align: 'center'
    });
    drawText(ctx, 'S A A C', CANVAS_W / 2, 124 + bob, {
      font: 'bold 64px "Courier New", monospace', color: '#e8404a', align: 'center', glow: '#e8404a'
    });

    /* ---- who you are taking down there ---- */
    const cx = CANVAS_W / 2, cy = 268;
    const current = characterAt(game.charIndex);

    for (let off = -2; off <= 2; off++) {
      const c = characterAt(game.charIndex + off);
      const x = cx + off * 128;
      const sel = off === 0;
      const s = sel ? 1.5 : 0.85;
      ctx.save();
      ctx.globalAlpha = sel ? 1 : 0.35 - Math.abs(off) * 0.08;
      if (sel) {
        const g = ctx.createRadialGradient(x, cy, 6, x, cy, 72);
        g.addColorStop(0, rgba(c.accent, 0.3));
        g.addColorStop(1, rgba(c.accent, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x - 80, cy - 80, 160, 160);
      }
      drawCharacterPortrait(ctx, c, x, cy + (sel ? Math.sin(t * 3) * 3 : 0), s, t);
      ctx.restore();
    }

    /* the arrows either side */
    const pulse = 0.45 + Math.sin(t * 5) * 0.2;
    drawText(ctx, '<', cx - 290, cy + 12, {
      font: 'bold 34px "Courier New", monospace', color: rgba('#f0e6d2', pulse), align: 'center'
    });
    drawText(ctx, '>', cx + 290, cy + 12, {
      font: 'bold 34px "Courier New", monospace', color: rgba('#f0e6d2', pulse), align: 'center'
    });

    drawText(ctx, current.name, cx, 362, {
      font: 'bold 30px "Courier New", monospace', color: current.accent,
      align: 'center', glow: current.accent
    });
    drawText(ctx, current.title, cx, 386, {
      font: 'italic 15px Georgia, serif', color: '#8d8496', align: 'center'
    });
    const blurb = wrapLines(ctx, current.blurb, 560, '14px "Courier New", monospace');
    for (let i = 0; i < blurb.length; i++) {
      drawText(ctx, blurb[i], cx, 414 + i * 19, {
        font: '14px "Courier New", monospace', color: '#b7aec4', align: 'center'
      });
    }

    drawText(ctx, 'A / D  or  < >   choose', cx, 474, {
      font: '13px "Courier New", monospace', color: '#6f6880', align: 'center'
    });

    const lines = [
      'WASD move      ARROWS shoot      E bomb      SHIFT steal      F graphics',
      'clear a room to open its doors. cracked walls are worth a bomb.',
      'do not shoot the ones that are not fighting back.'
    ];
    for (let i = 0; i < lines.length; i++) {
      drawText(ctx, lines[i], cx, 518 + i * 20, {
        font: '13px "Courier New", monospace', color: '#6f6880', align: 'center'
      });
    }

    if (Math.floor(t * 2) % 2 === 0) {
      drawText(ctx, 'PRESS ENTER TO BEGIN', cx, 600, {
        font: 'bold 22px "Courier New", monospace', color: '#f0e6d2', align: 'center'
      });
    }
  },

  drawGameOver: function (ctx, game) {
    this.dim(ctx, 0.8);
    drawText(ctx, 'YOU DIED', CANVAS_W / 2, 210, {
      font: 'bold 64px "Courier New", monospace', color: '#e8404a', align: 'center', glow: '#e8404a'
    });
    drawText(ctx, game.theme.name + '  ---  FLOOR ' + game.floorNum, CANVAS_W / 2, 252, {
      font: '18px "Courier New", monospace', color: '#b7aec4', align: 'center'
    });
    const s = game.stats;
    drawText(ctx, s.kills + ' killed   ' + s.rooms + ' rooms   ' + s.coins + ' coins taken   ' +
      s.crimes + ' crimes', CANVAS_W / 2, 284, {
      font: '15px "Courier New", monospace', color: '#8d8496', align: 'center'
    });
    if (game.player.items.length) {
      const names = game.player.items.map(function (i) { return i.name; }).join(', ');
      const lines = wrapLines(ctx, names, 700, '13px "Courier New", monospace');
      for (let i = 0; i < lines.length && i < 3; i++) {
        drawText(ctx, lines[i], CANVAS_W / 2, 318 + i * 18, {
          font: '13px "Courier New", monospace', color: '#6f6880', align: 'center'
        });
      }
    }
    if (Math.floor(game.time * 2) % 2 === 0) {
      drawText(ctx, 'PRESS R TO TRY AGAIN', CANVAS_W / 2, 420, {
        font: 'bold 22px "Courier New", monospace', color: '#f0e6d2', align: 'center'
      });
    }
    drawText(ctx, 'ESC for title screen', CANVAS_W / 2, 458, {
      font: '14px "Courier New", monospace', color: '#6f6880', align: 'center'
    });
  },

  drawVictory: function (ctx, game) {
    this.dim(ctx, 0.76);
    drawText(ctx, 'YOU GOT OUT', CANVAS_W / 2, 200, {
      font: 'bold 58px "Courier New", monospace', color: '#f0c53c', align: 'center', glow: '#f0c53c'
    });
    drawText(ctx, 'six floors, and whatever was at the bottom of them', CANVAS_W / 2, 242, {
      font: 'italic 17px Georgia, serif', color: '#e8dcc0', align: 'center'
    });
    const s = game.stats;
    drawText(ctx, s.kills + ' killed   ' + s.rooms + ' rooms   ' + s.coins + ' coins   ' +
      game.player.items.length + ' items   ' + s.crimes + ' crimes',
      CANVAS_W / 2, 290, { font: '16px "Courier New", monospace', color: '#b7aec4', align: 'center' });
    if (Math.floor(game.time * 2) % 2 === 0) {
      drawText(ctx, 'PRESS ENTER TO KEEP GOING DEEPER', CANVAS_W / 2, 382, {
        font: 'bold 21px "Courier New", monospace', color: '#f0e6d2', align: 'center'
      });
    }
    drawText(ctx, 'R for a new run    ---    ESC for title screen', CANVAS_W / 2, 424, {
      font: '14px "Courier New", monospace', color: '#6f6880', align: 'center'
    });
  },

  drawPause: function (ctx, game) {
    this.dim(ctx, 0.66);
    drawText(ctx, 'PAUSED', CANVAS_W / 2, 200, {
      font: 'bold 46px "Courier New", monospace', color: '#f0e6d2', align: 'center'
    });
    const p = game.player;
    const rows = [
      ['WASD', 'move'],
      ['ARROW KEYS', 'shoot'],
      ['E / SPACE', 'drop a bomb (' + p.bombs + ' left)'],
      ['SHIFT', 'steal from a shop'],
      ['F', 'toggle lighting (' + Renderer.quality + ')'],
      ['R', 'restart the run']
    ];
    for (let i = 0; i < rows.length; i++) {
      drawText(ctx, rows[i][0], CANVAS_W / 2 - 20, 260 + i * 26, {
        font: 'bold 15px "Courier New", monospace', color: '#c9c2d6', align: 'right'
      });
      drawText(ctx, rows[i][1], CANVAS_W / 2 + 20, 260 + i * 26, {
        font: '15px "Courier New", monospace', color: '#8d8496', align: 'left'
      });
    }
    drawText(ctx, 'P to resume', CANVAS_W / 2, 450, {
      font: '15px "Courier New", monospace', color: '#f0e6d2', align: 'center'
    });
  }
};
