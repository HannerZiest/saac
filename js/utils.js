/* =========================================================================
   utils.js -- constants, math, collision primitives and drawing helpers.
   ========================================================================= */

/* ---- World geometry ---------------------------------------------------- */
const TILE = 64;
const ROOM_COLS = 15;
const ROOM_ROWS = 9;
const ROOM_W = TILE * ROOM_COLS;   // 960
const ROOM_H = TILE * ROOM_ROWS;   // 576
const HUD_H = 64;
const CANVAS_W = ROOM_W;           // 960
const CANVAS_H = ROOM_H + HUD_H;   // 640

const DOOR_COL = 7;
const DOOR_ROW = 4;

/* Directions: 0 = North, 1 = East, 2 = South, 3 = West. */
const DIRS = [
  { name: 'N', dx: 0, dy: -1 },
  { name: 'E', dx: 1, dy: 0 },
  { name: 'S', dx: 0, dy: 1 },
  { name: 'W', dx: -1, dy: 0 }
];
const OPPOSITE = [2, 3, 0, 1];

/* Room categories. */
const SOUL_MAX = 12;               // six soul hearts, in half-heart units

const ROOM_START = 'start';
const ROOM_NORMAL = 'normal';
const ROOM_TREASURE = 'treasure';
const ROOM_BOSS = 'boss';
const ROOM_SHOP = 'shop';
const ROOM_SECRET = 'secret';
const ROOM_DEVIL = 'devil';
const ROOM_ANGEL = 'angel';

/* ---- Math -------------------------------------------------------------- */
function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function rand(lo, hi) { return lo + Math.random() * (hi - lo); }
function randInt(lo, hi) { return Math.floor(lo + Math.random() * (hi - lo + 1)); }
function choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function chance(p) { return Math.random() < p; }
function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
function dist2(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; }
function angleTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

function normalizeTo(ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const d = Math.hypot(dx, dy);
  if (d < 0.0001) return { x: 0, y: 0 };
  return { x: dx / d, y: dy / d };
}

/* Stable pseudo-random in [0,1) from two integers (texture that doesn't
   shimmer between frames). */
function hash2(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

/* ---- Colour ------------------------------------------------------------ */
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3
    ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2] : h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex(r, g, b) {
  return '#' + ((1 << 24) + (Math.round(clamp(r, 0, 255)) << 16) +
    (Math.round(clamp(g, 0, 255)) << 8) + Math.round(clamp(b, 0, 255))).toString(16).slice(1);
}

function rgba(hex, a) {
  const c = hexToRgb(hex);
  return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')';
}

/* Blend two hex colours; t = 0 gives a, t = 1 gives b. */
function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(lerp(A.r, B.r, t), lerp(A.g, B.g, t), lerp(A.b, B.b, t));
}

function shade(hex, amount) {
  const c = hexToRgb(hex);
  return rgbToHex(c.r + amount, c.g + amount, c.b + amount);
}

/* ---- Collision --------------------------------------------------------- */
function rect(x, y, w, h) { return { x: x, y: y, w: w, h: h }; }

function circleHitsRect(cx, cy, r, R) {
  const nx = clamp(cx, R.x, R.x + R.w);
  const ny = clamp(cy, R.y, R.y + R.h);
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

/* Push a circular body {x,y,r} out of a rect. Returns the normal or null. */
function resolveCircleRect(body, R) {
  const nx = clamp(body.x, R.x, R.x + R.w);
  const ny = clamp(body.y, R.y, R.y + R.h);
  let dx = body.x - nx, dy = body.y - ny;
  const d2 = dx * dx + dy * dy;
  if (d2 >= body.r * body.r) return null;

  if (d2 > 0.000001) {
    const d = Math.sqrt(d2);
    const push = body.r - d;
    dx /= d; dy /= d;
    body.x += dx * push;
    body.y += dy * push;
    return { x: dx, y: dy };
  }
  const left = body.x - R.x;
  const right = (R.x + R.w) - body.x;
  const top = body.y - R.y;
  const bottom = (R.y + R.h) - body.y;
  const m = Math.min(left, right, top, bottom);
  if (m === left) { body.x = R.x - body.r; return { x: -1, y: 0 }; }
  if (m === right) { body.x = R.x + R.w + body.r; return { x: 1, y: 0 }; }
  if (m === top) { body.y = R.y - body.r; return { x: 0, y: -1 }; }
  body.y = R.y + R.h + body.r;
  return { x: 0, y: 1 };
}

function circlesOverlap(a, b) {
  const rr = a.r + b.r;
  const dx = b.x - a.x, dy = b.y - a.y;
  return dx * dx + dy * dy < rr * rr;
}

/* ---- Drawing ----------------------------------------------------------- */
function fillCircle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function strokeCircle(ctx, x, y, r, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width || 1;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}

/* A sphere-shaded blob: the bread and butter of every creature in here.
   Light comes from the upper left, so everything reads as rounded. */
function fillOrb(ctx, x, y, r, color, opts) {
  const o = opts || {};
  const light = o.light || shade(color, 52);
  const dark = o.dark || shade(color, -46);
  const g = ctx.createRadialGradient(
    x - r * 0.35, y - r * 0.42, r * 0.08,
    x, y + r * 0.1, r * 1.05);
  g.addColorStop(0, light);
  g.addColorStop(0.45, color);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  if (o.squashX || o.squashY) {
    ctx.ellipse(x, y, r * (o.squashX || 1), r * (o.squashY || 1), o.rot || 0, 0, Math.PI * 2);
  } else {
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();

  if (o.rim !== false) {
    ctx.strokeStyle = 'rgba(0,0,0,0.38)';
    ctx.lineWidth = o.rimWidth || 2;
    ctx.stroke();
  }
  if (o.gloss !== false) {
    ctx.fillStyle = 'rgba(255,255,255,' + (o.glossA || 0.22) + ')';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.33, y - r * 0.4, r * 0.26, r * 0.17, -0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* Ground shadow. Soft, slightly offset away from the room's key light. */
function dropShadow(ctx, x, y, rx, ry, alpha) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,' + (alpha === undefined ? 0.34 : alpha) + ')';
  ctx.filter = 'blur(3px)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/* Irregular blob outline -- for organic things that shouldn't be circles. */
function blobPath(ctx, x, y, r, points, wobble, phase) {
  ctx.beginPath();
  for (let i = 0; i <= points; i++) {
    const a = (i / points) * Math.PI * 2;
    const rr = r * (1 + Math.sin(a * 3 + phase) * wobble + Math.cos(a * 5 - phase * 0.7) * wobble * 0.5);
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function star(ctx, x, y, outer, inner, points, rot) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2 + (rot || 0);
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawText(ctx, text, x, y, opts) {
  const o = opts || {};
  ctx.font = o.font || '16px "Courier New", monospace';
  ctx.textAlign = o.align || 'left';
  ctx.textBaseline = o.baseline || 'alphabetic';
  if (o.glow) {
    ctx.save();
    ctx.shadowColor = o.glow;
    ctx.shadowBlur = o.glowSize || 14;
    ctx.fillStyle = o.color || '#fff';
    ctx.fillText(text, x, y);
    ctx.restore();
  }
  if (o.shadow !== false) {
    ctx.fillStyle = o.shadowColor || 'rgba(0,0,0,0.75)';
    ctx.fillText(text, x + 2, y + 2);
  }
  ctx.fillStyle = o.color || '#fff';
  ctx.fillText(text, x, y);
}

/* Heart glyph. fill: 0 = empty, 0.5 = half, 1 = full. */
function drawHeart(ctx, x, y, size, fill, colorFull, colorEmpty) {
  const full = colorFull || '#e8404a';
  const empty = colorEmpty || '#3a2a30';
  const s = size;

  function heartPath() {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.32);
    ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
    ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.8, x, y + s);
    ctx.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
    ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.32);
    ctx.closePath();
  }

  heartPath();
  ctx.fillStyle = empty;
  ctx.fill();

  if (fill > 0) {
    ctx.save();
    heartPath();
    ctx.clip();
    const g = ctx.createLinearGradient(x - s * 0.5, y, x + s * 0.5, y + s);
    g.addColorStop(0, shade(full, 40));
    g.addColorStop(1, shade(full, -34));
    ctx.fillStyle = g;
    ctx.fillRect(x - s * 0.5, y - s * 0.1, fill >= 1 ? s : s * 0.5, s * 1.3);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.ellipse(x - s * 0.22, y + s * 0.22, s * 0.12, s * 0.09, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  heartPath();
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/* Coin glyph, used for pickups, prices and the HUD. */
function drawCoin(ctx, x, y, r, spin) {
  /* it spins, but never all the way edge-on: a coin you cannot see is a bug */
  const sq = 0.42 + Math.abs(Math.cos(spin || 0)) * 0.58;
  ctx.save();
  const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  g.addColorStop(0, '#ffe79a');
  g.addColorStop(0.5, '#f0c53c');
  g.addColorStop(1, '#9c7416');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(1.5, r * sq), r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6e5110';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (sq > 0.62) {
    ctx.fillStyle = 'rgba(110,81,16,0.75)';
    ctx.font = 'bold ' + Math.round(r * 1.3) + 'px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('c', x, y + 1);
  }
  ctx.restore();
}
