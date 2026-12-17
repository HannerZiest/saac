/* =========================================================================
   themes.js -- floor themes.

   A theme owns the look of a whole floor: stone and floor colours, the
   ambient darkness the lighting pass multiplies in, the colour of the
   torches, the drifting motes in the air, which hazards show up -- and it
   stains the enemies that live there, both their colour and their name.
   ========================================================================= */

const THEMES = [
  {
    id: 'basement',
    name: 'THE BASEMENT',
    floorA: '#4a3f37', floorB: '#413730', grout: '#2b231e',
    wall: '#6b5a4e', wallTop: '#7d6b5d', wallLine: '#3a302a',
    speck: '#564a40',
    ambient: '#2a1f28', ambientLevel: 0.46,   // 0 = pitch black, 1 = no darkening
    lightColor: '#ffb066', lightFlicker: 0.14,
    tint: '#c08a5a', tintAmount: 0.12,
    prefix: '',
    mote: { color: '#d8b48a', rate: 1.4, rise: -6, size: 1.6, drift: 10 },
    hazards: ['spike', 'fire', 'dart'],
    decor: 'cracks',
    hpMul: 1, speedMul: 1
  },
  {
    id: 'caves',
    name: 'THE FLOODED CAVES',
    floorA: '#2f4450', floorB: '#283b46', grout: '#1a2830',
    wall: '#436070', wallTop: '#527484', wallLine: '#22343e',
    speck: '#3b5867',
    ambient: '#16303c', ambientLevel: 0.42,
    lightColor: '#74d8ff', lightFlicker: 0.08,
    tint: '#4fa8c8', tintAmount: 0.2,
    prefix: 'Drowned ',
    mote: { color: '#9fe4ff', rate: 2.2, rise: 14, size: 1.8, drift: 6 },
    hazards: ['pit', 'spike', 'dart'],
    decor: 'puddles',
    hpMul: 1.08, speedMul: 1.02
  },
  {
    id: 'catacombs',
    name: 'THE CATACOMBS',
    floorA: '#3b3a44', floorB: '#33323c', grout: '#211f28',
    wall: '#575468', wallTop: '#6a6578', wallLine: '#2b2936',
    speck: '#4a4858',
    ambient: '#1c2234', ambientLevel: 0.34,
    lightColor: '#9cffb8', lightFlicker: 0.22,
    tint: '#8fae9a', tintAmount: 0.22,
    prefix: 'Rotten ',
    mote: { color: '#b8ffcf', rate: 1.8, rise: -12, size: 2.1, drift: 16 },
    hazards: ['spike', 'pit', 'fire', 'dart'],
    decor: 'bones',
    hpMul: 1.16, speedMul: 1.04
  },
  {
    id: 'depths',
    name: 'THE SCRAP DEPTHS',
    floorA: '#33303f', floorB: '#2c2937', grout: '#1b1926',
    wall: '#4b4760', wallTop: '#5c5774', wallLine: '#272435',
    speck: '#423e55',
    ambient: '#1a1430', ambientLevel: 0.36,
    lightColor: '#d070ff', lightFlicker: 0.3,
    tint: '#9a6ad0', tintAmount: 0.24,
    prefix: 'Rusted ',
    mote: { color: '#ffb46a', rate: 2.6, rise: -20, size: 1.5, drift: 22 },
    hazards: ['spike', 'dart', 'pit', 'fire'],
    decor: 'plates',
    hpMul: 1.25, speedMul: 1.06
  },
  {
    id: 'womb',
    name: 'THE WOMB',
    floorA: '#5e2730', floorB: '#532128', grout: '#38151c',
    wall: '#7d3340', wallTop: '#95414f', wallLine: '#4a1a22',
    speck: '#6e2c37',
    ambient: '#3a0e1c', ambientLevel: 0.44,
    lightColor: '#ff7a8c', lightFlicker: 0.18,
    tint: '#d8465c', tintAmount: 0.26,
    prefix: 'Fleshbound ',
    mote: { color: '#ff9db0', rate: 2.0, rise: 10, size: 2.4, drift: 8 },
    hazards: ['spike', 'fire', 'pit', 'dart'],
    decor: 'veins',
    hpMul: 1.34, speedMul: 1.08
  },
  {
    id: 'hell',
    name: 'THE HELLGATE',
    floorA: '#2e2026', floorB: '#271a20', grout: '#160e12',
    wall: '#45292e', wallTop: '#5a353b', wallLine: '#1f1216',
    speck: '#55302f',
    ambient: '#2c0d0c', ambientLevel: 0.3,
    lightColor: '#ff7a2a', lightFlicker: 0.34,
    tint: '#ff6a2a', tintAmount: 0.3,
    prefix: 'Infernal ',
    mote: { color: '#ffae4a', rate: 3.4, rise: -26, size: 2.0, drift: 18 },
    hazards: ['fire', 'spike', 'pit', 'dart'],
    decor: 'lava',
    hpMul: 1.44, speedMul: 1.1
  }
];

function themeForFloor(n) {
  /* Floors 1..6 walk the list in order; beyond that it loops, and the
     difficulty multipliers keep climbing through the floor number. */
  return THEMES[(n - 1) % THEMES.length];
}

/* Stain an enemy colour toward the floor it was found on. */
function themeTint(theme, color) {
  return mixHex(color, theme.tint, theme.tintAmount);
}

/* Per-tile floor decoration. Deterministic from the room + tile so it
   never shimmers. Drawn under everything else. */
function drawThemeDecor(ctx, theme, x, y, n, time) {
  switch (theme.decor) {
    case 'cracks':
      if (n > 0.86) {
        ctx.strokeStyle = 'rgba(0,0,0,0.3)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x + 8 + n * 20, y + 10);
        ctx.lineTo(x + 20 + n * 16, y + 32 + n * 10);
        ctx.lineTo(x + 14 + n * 30, y + 52);
        ctx.stroke();
      }
      break;

    case 'puddles':
      if (n > 0.72) {
        const r = 10 + n * 14;
        const g = ctx.createRadialGradient(x + 32, y + 36, 2, x + 32, y + 36, r);
        g.addColorStop(0, 'rgba(120,200,230,0.26)');
        g.addColorStop(1, 'rgba(120,200,230,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x + 32, y + 36, r, r * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(180,235,255,' + (0.1 + Math.sin(time * 1.6 + n * 9) * 0.05) + ')';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      break;

    case 'bones':
      if (n > 0.88) {
        ctx.save();
        ctx.translate(x + 32, y + 34);
        ctx.rotate(n * 6.28);
        ctx.fillStyle = 'rgba(214,210,190,0.26)';
        ctx.fillRect(-13, -2, 26, 4);
        fillCircle(ctx, -13, -2, 3.4, 'rgba(214,210,190,0.26)');
        fillCircle(ctx, -13, 2, 3.4, 'rgba(214,210,190,0.26)');
        fillCircle(ctx, 13, -2, 3.4, 'rgba(214,210,190,0.26)');
        fillCircle(ctx, 13, 2, 3.4, 'rgba(214,210,190,0.26)');
        ctx.restore();
      }
      break;

    case 'plates':
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 4.5, y + 4.5, TILE - 9, TILE - 9);
      if (n > 0.5) {
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(x + 8, y + 8, 5, 5);
        ctx.fillRect(x + TILE - 13, y + TILE - 13, 5, 5);
      }
      break;

    case 'veins':
      if (n > 0.6) {
        ctx.strokeStyle = 'rgba(255,120,140,' + (0.08 + n * 0.1 + Math.sin(time * 2 + n * 11) * 0.04) + ')';
        ctx.lineWidth = 2 + n * 2;
        ctx.beginPath();
        ctx.moveTo(x, y + 20 + n * 24);
        ctx.quadraticCurveTo(x + 32, y + 10 + n * 44, x + TILE, y + 24 + n * 16);
        ctx.stroke();
      }
      break;

    case 'lava':
      if (n > 0.8) {
        const pulse = 0.14 + Math.sin(time * 2.4 + n * 13) * 0.07;
        const g = ctx.createRadialGradient(x + 32, y + 32, 2, x + 32, y + 32, 26);
        g.addColorStop(0, 'rgba(255,140,40,' + pulse + ')');
        g.addColorStop(1, 'rgba(255,90,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, TILE, TILE);
      }
      break;
  }
}
