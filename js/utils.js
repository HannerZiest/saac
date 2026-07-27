/* =========================================================================
   utils.js -- shared constants, math helpers and collision primitives.
   ========================================================================= */

/* ---- World geometry ----------------------------------------------------
   Every room is the same size: a 15x9 grid of 64px tiles. The outermost
   ring of tiles is wall, so the walkable interior is 13x7 tiles.
   The HUD occupies a strip above the room, so all room-space drawing is
   translated down by HUD_H.                                              */
const TILE = 64;
const ROOM_COLS = 15;
const ROOM_ROWS = 9;
const ROOM_W = TILE * ROOM_COLS;   // 960
const ROOM_H = TILE * ROOM_ROWS;   // 576
const HUD_H = 64;
const CANVAS_W = ROOM_W;           // 960
const CANVAS_H = ROOM_H + HUD_H;   // 640

/* Door gaps sit in the middle of each wall. */
const DOOR_COL = 7;                // centre column (0..14)
const DOOR_ROW = 4;                // centre row    (0..8)

/* Directions: 0 = North, 1 = East, 2 = South, 3 = West. */
const DIRS = [
  { name: 'N', dx: 0, dy: -1 },
  { name: 'E', dx: 1, dy: 0 },
  { name: 'S', dx: 0, dy: 1 },
  { name: 'W', dx: -1, dy: 0 }
];
const OPPOSITE = [2, 3, 0, 1];

/* Room categories. */
const ROOM_START = 'start';
const ROOM_NORMAL = 'normal';
const ROOM_TREASURE = 'treasure';
const ROOM_BOSS = 'boss';

/* ---- Math helpers ------------------------------------------------------ */
function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function rand(lo, hi) { return lo + Math.random() * (hi - lo); }
function randInt(lo, hi) { return Math.floor(lo + Math.random() * (hi - lo + 1)); }
function choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function chance(p) { return Math.random() < p; }
function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }

/* Shuffle in place (Fisher-Yates). */
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

/* Unit vector from a to b; returns {x:0,y:0} when the points coincide. */
function normalizeTo(ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const d = Math.hypot(dx, dy);
  if (d < 0.0001) return { x: 0, y: 0 };
  return { x: dx / d, y: dy / d };
}

/* ---- Collision --------------------------------------------------------- */
function rect(x, y, w, h) { return { x: x, y: y, w: w, h: h }; }

/* Does a circle overlap an axis-aligned rectangle? */
function circleHitsRect(cx, cy, r, R) {
  const nx = clamp(cx, R.x, R.x + R.w);
  const ny = clamp(cy, R.y, R.y + R.h);
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

/* Push a circular body {x,y,r} out of a rectangle.
   Returns the collision normal (pointing away from the rect) or null. */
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

  /* Centre is inside the rect -- eject along the shallowest axis. */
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

/* Circle/circle overlap test. */
function circlesOverlap(a, b) {
  const rr = a.r + b.r;
  const dx = b.x - a.x, dy = b.y - a.y;
  return dx * dx + dy * dy < rr * rr;
}

/* ---- Drawing helpers --------------------------------------------------- */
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

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawText(ctx, text, x, y, opts) {
  const o = opts || {};
  ctx.font = o.font || '16px "Courier New", monospace';
  ctx.textAlign = o.align || 'left';
  ctx.textBaseline = o.baseline || 'alphabetic';
  if (o.shadow !== false) {
    ctx.fillStyle = o.shadowColor || 'rgba(0,0,0,0.75)';
    ctx.fillText(text, x + 2, y + 2);
  }
  ctx.fillStyle = o.color || '#fff';
  ctx.fillText(text, x, y);
}

/* A single heart glyph, used by the HUD and by heart pickups.
   fill: 0 = empty, 0.5 = half, 1 = full. */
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
    ctx.fillStyle = full;
    const w = fill >= 1 ? s : s * 0.5;
    ctx.fillRect(x - s * 0.5, y - s * 0.1, w, s * 1.3);
    /* highlight */
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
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
