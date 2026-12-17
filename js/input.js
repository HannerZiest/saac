/* =========================================================================
   input.js -- keyboard state.

   WASD moves, the arrow keys shoot (most recently pressed arrow wins),
   E or Space drops a bomb, Shift is the steal modifier in shops.
   ========================================================================= */

const ARROW_DIR = {
  ArrowUp: 0,
  ArrowRight: 1,
  ArrowDown: 2,
  ArrowLeft: 3
};

const SWALLOWED = {
  ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1,
  Space: 1, KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1,
  Enter: 1, KeyP: 1, KeyR: 1, KeyE: 1, KeyF: 1, Tab: 1
};

const Input = {
  down: {},
  justDown: {},
  arrowStack: [],

  init: function () {
    window.addEventListener('keydown', (e) => {
      if (SWALLOWED[e.code]) e.preventDefault();
      if (e.repeat) return;
      this.down[e.code] = true;
      this.justDown[e.code] = true;
      if (ARROW_DIR[e.code] !== undefined && this.arrowStack.indexOf(e.code) === -1) {
        this.arrowStack.push(e.code);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (SWALLOWED[e.code]) e.preventDefault();
      this.down[e.code] = false;
      const i = this.arrowStack.indexOf(e.code);
      if (i !== -1) this.arrowStack.splice(i, 1);
    });

    window.addEventListener('blur', () => this.clear());
  },

  clear: function () {
    this.down = {};
    this.justDown = {};
    this.arrowStack = [];
  },

  isDown: function (code) { return !!this.down[code]; },
  pressed: function (code) { return !!this.justDown[code]; },

  pressedAny: function (codes) {
    for (let i = 0; i < codes.length; i++) if (this.justDown[codes[i]]) return true;
    return false;
  },

  downAny: function (codes) {
    for (let i = 0; i < codes.length; i++) if (this.down[codes[i]]) return true;
    return false;
  },

  moveVector: function () {
    let x = 0, y = 0;
    if (this.isDown('KeyA')) x -= 1;
    if (this.isDown('KeyD')) x += 1;
    if (this.isDown('KeyW')) y -= 1;
    if (this.isDown('KeyS')) y += 1;
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.SQRT2;
      x *= inv; y *= inv;
    }
    return { x: x, y: y };
  },

  shootDir: function () {
    for (let i = this.arrowStack.length - 1; i >= 0; i--) {
      const code = this.arrowStack[i];
      if (this.down[code]) return ARROW_DIR[code];
    }
    return -1;
  },

  bombPressed: function () { return this.pressedAny(['KeyE', 'Space']); },
  stealing: function () { return this.downAny(['ShiftLeft', 'ShiftRight']); },

  endFrame: function () { this.justDown = {}; }
};
