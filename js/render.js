/* =========================================================================
   render.js -- the lighting pipeline.

   The room is drawn flat first, then two full-screen passes go over it:

     1. LIGHT   every torch, fire, tear and explosion registers a light.
                They are accumulated additively into a half-resolution
                buffer that starts at the theme's ambient darkness, and
                the result is multiplied over the room. Unlit corners go
                dark and coloured, lit areas keep their colour.

     2. BLOOM   anything that should glow registers an emissive blob.
                Those go into a quarter-resolution buffer, get blurred,
                and are screened back on top.

   Both buffers are low resolution on purpose: upscaling is what makes the
   falloff smooth, and it keeps the whole thing cheap enough for 60fps.
   Press F in game to drop to the flat look.
   ========================================================================= */

const Renderer = {
  quality: 'high',
  lights: [],
  glows: [],
  _vignette: null,

  init: function () {
    const mk = function (w, h) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c;
    };
    this.lightCanvas = mk(Math.ceil(ROOM_W / 2), Math.ceil(ROOM_H / 2));
    this.lightCtx = this.lightCanvas.getContext('2d');
    this.bloomCanvas = mk(Math.ceil(ROOM_W / 4), Math.ceil(ROOM_H / 4));
    this.bloomCtx = this.bloomCanvas.getContext('2d');
  },

  toggleQuality: function () {
    this.quality = this.quality === 'high' ? 'low' : 'high';
    return this.quality;
  },

  beginFrame: function () {
    this.lights.length = 0;
    this.glows.length = 0;
  },

  /* Room-space light. intensity scales the brightness, flicker adds a
     per-light wobble driven by the caller's own time. */
  addLight: function (x, y, radius, color, intensity) {
    this.lights.push({ x: x, y: y, r: radius, c: color || '#ffffff', i: intensity === undefined ? 1 : intensity });
  },

  /* Room-space glow blob for the bloom pass. */
  addGlow: function (x, y, radius, color, alpha) {
    this.glows.push({ x: x, y: y, r: radius, c: color || '#ffffff', a: alpha === undefined ? 1 : alpha });
  },

  /* Called with the main context already translated into room space. */
  composite: function (ctx, theme, time) {
    if (this.quality === 'low') {
      /* Flat mode still gets a cheap ambient wash so themes stay distinct. */
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = mixHex(theme.ambient, '#ffffff', clamp(theme.ambientLevel + 0.3, 0, 1));
      ctx.fillRect(0, 0, ROOM_W, ROOM_H);
      ctx.restore();
      this.drawVignette(ctx, 0.5);
      return;
    }

    this.compositeLights(ctx, theme, time);
    this.compositeBloom(ctx);
    this.drawVignette(ctx, 0.72);
  },

  compositeLights: function (ctx, theme, time) {
    const lc = this.lightCtx;
    const s = 0.5;   // buffer scale

    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.globalCompositeOperation = 'source-over';
    lc.fillStyle = mixHex(theme.ambient, '#ffffff', theme.ambientLevel);
    lc.fillRect(0, 0, this.lightCanvas.width, this.lightCanvas.height);

    lc.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.lights.length; i++) {
      const L = this.lights[i];
      const flick = 1 + Math.sin(time * 11 + i * 2.3) * theme.lightFlicker * 0.5
        + Math.sin(time * 27.3 + i) * theme.lightFlicker * 0.25;
      const r = Math.max(2, L.r * s * flick);
      const x = L.x * s, y = L.y * s;
      const g = lc.createRadialGradient(x, y, r * 0.06, x, y, r);
      const inner = L.i >= 1 ? L.c : mixHex('#000000', L.c, L.i);
      g.addColorStop(0, rgba(inner, Math.min(1, 0.95 * L.i)));
      g.addColorStop(0.45, rgba(L.c, 0.4 * L.i));
      g.addColorStop(1, rgba(L.c, 0));
      lc.fillStyle = g;
      lc.fillRect(x - r, y - r, r * 2, r * 2);
    }

    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.lightCanvas, 0, 0, ROOM_W, ROOM_H);
    ctx.restore();
  },

  compositeBloom: function (ctx) {
    if (!this.glows.length) return;
    const bc = this.bloomCtx;
    const s = 0.25;

    bc.setTransform(1, 0, 0, 1, 0, 0);
    bc.clearRect(0, 0, this.bloomCanvas.width, this.bloomCanvas.height);
    bc.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.glows.length; i++) {
      const G = this.glows[i];
      const r = Math.max(1.5, G.r * s);
      const x = G.x * s, y = G.y * s;
      const g = bc.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(G.c, 0.9 * G.a));
      g.addColorStop(0.5, rgba(G.c, 0.35 * G.a));
      g.addColorStop(1, rgba(G.c, 0));
      bc.fillStyle = g;
      bc.fillRect(x - r, y - r, r * 2, r * 2);
    }

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.filter = 'blur(3px)';
    ctx.globalAlpha = 0.85;
    ctx.drawImage(this.bloomCanvas, 0, 0, ROOM_W, ROOM_H);
    ctx.filter = 'none';
    ctx.restore();
  },

  drawVignette: function (ctx, strength) {
    if (!this._vignette) {
      const g = ctx.createRadialGradient(
        ROOM_W / 2, ROOM_H / 2, ROOM_H * 0.34,
        ROOM_W / 2, ROOM_H / 2, ROOM_W * 0.72);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.65, 'rgba(0,0,0,0.26)');
      g.addColorStop(1, 'rgba(0,0,0,0.72)');
      this._vignette = g;
    }
    ctx.save();
    ctx.globalAlpha = strength;
    ctx.fillStyle = this._vignette;
    ctx.fillRect(0, 0, ROOM_W, ROOM_H);
    ctx.restore();
  }
};
