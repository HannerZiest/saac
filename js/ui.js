/* =========================================================================
   ui.js -- HUD, minimap, boss bar, toasts and the full-screen states.
   Everything here draws in *canvas* space (not room space).
   ========================================================================= */

const UI = {

  /* ---- HUD strip along the top ---------------------------------------- */
  drawHUD: function (ctx, game) {
    const p = game.player;

    ctx.fillStyle = '#15121a';
    ctx.fillRect(0, 0, CANVAS_W, HUD_H);
    ctx.fillStyle = '#2b2534';
    ctx.fillRect(0, HUD_H - 3, CANVAS_W, 3);

    /* hearts (6 per row, wraps for big health pools) */
    const hearts = Math.ceil(p.maxHealth / 2);
    const size = 22, gap = 26;
    for (let i = 0; i < hearts; i++) {
      const col = i % 6, row = Math.floor(i / 6);
      const remaining = p.health - i * 2;
      const fill = remaining >= 2 ? 1 : (remaining === 1 ? 0.5 : 0);
      drawHeart(ctx, 22 + col * gap, 6 + row * 27, size, fill);
    }

    /* stats */
    const statY = 26;
    drawText(ctx, 'DMG ' + p.damage.toFixed(1), 200, statY, { font: '13px "Courier New", monospace', color: '#d8c9a8' });
    drawText(ctx, 'SPD ' + Math.round(p.speed), 200, statY + 18, { font: '13px "Courier New", monospace', color: '#a8d8c9' });
    drawText(ctx, 'RATE ' + p.fireRate.toFixed(1), 300, statY, { font: '13px "Courier New", monospace', color: '#c9a8d8' });
    drawText(ctx, 'RANGE ' + Math.round(p.tearLife * p.shotSpeed), 300, statY + 18, { font: '13px "Courier New", monospace', color: '#a8bcd8' });

    /* floor / room readout */
    const floor = game.floor;
    drawText(ctx, 'FLOOR ' + game.floorNum, 480, 26, {
      font: 'bold 20px "Courier New", monospace', color: '#f0e6d2', align: 'center'
    });
    drawText(ctx, 'ROOMS ' + floor.clearedCount() + '/' + floor.list.length, 480, 46, {
      font: '13px "Courier New", monospace', color: '#8d8496', align: 'center'
    });

    /* collected items */
    let ix = 600;
    for (let i = 0; i < p.items.length && i < 10; i++) {
      p.items[i].draw(ctx, ix, 30, 26);
      ix += 30;
    }
  },

  /* ---- minimap, floating in the top-right of the play area ------------- */
  drawMinimap: function (ctx, game) {
    const floor = game.floor;
    const b = floor.bounds();
    const cw = 18, ch = 13, gap = 3;
    const cols = b.maxX - b.minX + 1;
    const rows = b.maxY - b.minY + 1;
    const pad = 8;
    const w = cols * (cw + gap) - gap + pad * 2;
    const h = rows * (ch + gap) - gap + pad * 2;
    const x0 = CANVAS_W - w - 14;
    const y0 = HUD_H + 14;

    ctx.save();
    ctx.fillStyle = 'rgba(10,9,13,0.72)';
    roundRect(ctx, x0, y0, w, h, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    roundRect(ctx, x0, y0, w, h, 6);
    ctx.stroke();

    for (let i = 0; i < floor.list.length; i++) {
      const r = floor.list[i];

      /* known = visited, or adjacent to somewhere we have been */
      let known = r.visited;
      if (!known) {
        for (let d = 0; d < 4; d++) {
          if (!r.doors[d]) continue;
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

      if (r.type === ROOM_BOSS) {
        fillCircle(ctx, x + cw / 2, y + ch / 2, 3.4, current ? '#a01f2c' : '#e04a58');
      } else if (r.type === ROOM_TREASURE) {
        fillCircle(ctx, x + cw / 2, y + ch / 2, 3.4, current ? '#9a7c17' : '#f0c53c');
      } else if (r.type === ROOM_START && !current) {
        ctx.fillStyle = '#c9c2d6';
        ctx.fillRect(x + cw / 2 - 2, y + ch / 2 - 2, 4, 4);
      }

      if (current) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(x - 1, y - 1, cw + 2, ch + 2);
      }
    }
    ctx.restore();
  },

  /* ---- boss health bar -------------------------------------------------- */
  drawBossBar: function (ctx, boss) {
    const w = 460, h = 16;
    const x = (CANVAS_W - w) / 2;
    const y = CANVAS_H - 34;
    const pct = clamp(boss.hp / boss.maxHp, 0, 1);

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    roundRect(ctx, x - 4, y - 4, w + 8, h + 8, 5);
    ctx.fill();
    ctx.fillStyle = '#2a1418';
    ctx.fillRect(x, y, w, h);
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#e8505f');
    g.addColorStop(1, '#8e1c28');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w * pct, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    drawText(ctx, boss.name, CANVAS_W / 2, y - 8, {
      font: 'bold 14px "Courier New", monospace', color: '#f0d8d8', align: 'center'
    });
    ctx.restore();
  },

  /* ---- item pickup toast ------------------------------------------------ */
  drawToast: function (ctx, toast) {
    const t = clamp(toast.t / 0.35, 0, 1) * clamp(toast.life / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = t;
    const y = CANVAS_H - 96;
    ctx.fillStyle = 'rgba(8,7,11,0.8)';
    roundRect(ctx, CANVAS_W / 2 - 190, y - 34, 380, 58, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 2;
    roundRect(ctx, CANVAS_W / 2 - 190, y - 34, 380, 58, 8);
    ctx.stroke();
    drawText(ctx, toast.name, CANVAS_W / 2, y - 10, {
      font: 'bold 18px "Courier New", monospace', color: '#f6ecd8', align: 'center'
    });
    drawText(ctx, toast.desc, CANVAS_W / 2, y + 12, {
      font: '14px "Courier New", monospace', color: '#b7aec4', align: 'center'
    });
    ctx.restore();
  },

  /* ---- full-screen overlays -------------------------------------------- */
  dim: function (ctx, alpha) {
    ctx.fillStyle = 'rgba(6,5,8,' + alpha + ')';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  },

  drawTitle: function (ctx, game) {
    const t = game.time;
    ctx.fillStyle = '#0d0b10';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    /* drifting tears in the background */
    for (let i = 0; i < 24; i++) {
      const x = ((i * 137 + t * (18 + (i % 5) * 7)) % (CANVAS_W + 60)) - 30;
      const y = (i * 71 % CANVAS_H);
      ctx.globalAlpha = 0.10 + (i % 4) * 0.03;
      fillCircle(ctx, x, y, 6 + (i % 3) * 3, '#7fd4f0');
    }
    ctx.globalAlpha = 1;

    const bob = Math.sin(t * 2) * 4;
    drawText(ctx, 'THE BINDING OF', CANVAS_W / 2, 150 + bob, {
      font: 'bold 30px "Courier New", monospace', color: '#b7aec4', align: 'center'
    });
    drawText(ctx, 'S A A C', CANVAS_W / 2, 216 + bob, {
      font: 'bold 76px "Courier New", monospace', color: '#e8404a', align: 'center'
    });
    drawText(ctx, 'a small roguelike in a basement', CANVAS_W / 2, 250 + bob, {
      font: '15px "Courier New", monospace', color: '#6f6880', align: 'center'
    });

    const lines = [
      'WASD .............. move',
      'ARROW KEYS ........ shoot',
      'P ................. pause      R ..... restart',
      '',
      'clear every enemy in a room to open its doors',
      'find the boss room and kill what lives there'
    ];
    for (let i = 0; i < lines.length; i++) {
      drawText(ctx, lines[i], CANVAS_W / 2, 330 + i * 24, {
        font: '15px "Courier New", monospace', color: '#8d8496', align: 'center'
      });
    }

    if (Math.floor(t * 2) % 2 === 0) {
      drawText(ctx, 'PRESS ENTER TO BEGIN', CANVAS_W / 2, 530, {
        font: 'bold 24px "Courier New", monospace', color: '#f0e6d2', align: 'center'
      });
    }
  },

  drawGameOver: function (ctx, game) {
    this.dim(ctx, 0.78);
    drawText(ctx, 'YOU DIED', CANVAS_W / 2, 230, {
      font: 'bold 64px "Courier New", monospace', color: '#e8404a', align: 'center'
    });
    drawText(ctx, 'floor ' + game.floorNum + '  ---  ' + game.stats.kills + ' enemies slain  ---  ' +
      game.stats.rooms + ' rooms cleared', CANVAS_W / 2, 290, {
      font: '17px "Courier New", monospace', color: '#b7aec4', align: 'center'
    });
    if (game.player.items.length) {
      drawText(ctx, 'items: ' + game.player.items.map(function (i) { return i.name; }).join(', '),
        CANVAS_W / 2, 322, { font: '14px "Courier New", monospace', color: '#7e7688', align: 'center' });
    }
    if (Math.floor(game.time * 2) % 2 === 0) {
      drawText(ctx, 'PRESS R TO TRY AGAIN', CANVAS_W / 2, 400, {
        font: 'bold 22px "Courier New", monospace', color: '#f0e6d2', align: 'center'
      });
    }
    drawText(ctx, 'ESC for title screen', CANVAS_W / 2, 440, {
      font: '14px "Courier New", monospace', color: '#6f6880', align: 'center'
    });
  },

  drawWin: function (ctx, game) {
    this.dim(ctx, 0.74);
    drawText(ctx, 'FLOOR ' + game.floorNum + ' CLEARED', CANVAS_W / 2, 210, {
      font: 'bold 52px "Courier New", monospace', color: '#f0c53c', align: 'center'
    });
    drawText(ctx, 'THE GUTBAG IS DEAD', CANVAS_W / 2, 258, {
      font: '20px "Courier New", monospace', color: '#e8dcc0', align: 'center'
    });
    drawText(ctx, game.stats.kills + ' enemies slain  ---  ' + game.stats.rooms + ' rooms cleared',
      CANVAS_W / 2, 300, { font: '16px "Courier New", monospace', color: '#b7aec4', align: 'center' });
    if (Math.floor(game.time * 2) % 2 === 0) {
      drawText(ctx, 'PRESS ENTER TO DESCEND TO FLOOR ' + (game.floorNum + 1), CANVAS_W / 2, 388, {
        font: 'bold 22px "Courier New", monospace', color: '#f0e6d2', align: 'center'
      });
    }
    drawText(ctx, 'R to start a new run    ---    ESC for title screen', CANVAS_W / 2, 432, {
      font: '14px "Courier New", monospace', color: '#6f6880', align: 'center'
    });
  },

  drawPause: function (ctx, game) {
    this.dim(ctx, 0.62);
    drawText(ctx, 'PAUSED', CANVAS_W / 2, CANVAS_H / 2 - 10, {
      font: 'bold 46px "Courier New", monospace', color: '#f0e6d2', align: 'center'
    });
    drawText(ctx, 'P to resume    ---    R to restart the run', CANVAS_W / 2, CANVAS_H / 2 + 30, {
      font: '15px "Courier New", monospace', color: '#8d8496', align: 'center'
    });
  }
};
