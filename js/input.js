/* =========================================================================
   input.js -- keyboard state.

   Movement uses WASD, shooting uses the arrow keys. Arrow keys are kept in
   a small stack so that the most recently pressed direction wins (this is
   how Isaac feels when you roll from one arrow to another).
   ========================================================================= */

const ARROW_DIR = {
  ArrowUp: 0,
  ArrowRight: 1,
  ArrowDown: 2,
  ArrowLeft: 3
};

/* Keys we swallow so the page never scrolls / the browser never seeks. */
const SWALLOWED = {
  ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1,
  Space: 1, KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, Enter: 1, KeyP: 1, KeyR: 1
};

const Input = {
  down: {},        // code -> true while held
  justDown: {},    // code -> true for the frame the key went down
  arrowStack: [],  // codes of held arrow keys, most recent last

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

    /* Losing focus should not leave keys stuck down. */
    window.addEventListener('blur', () => this.clear());
  },

  clear: function () {
    this.down = {};
    this.justDown = {};
    this.arrowStack = [];
  },

  isDown: function (code) { return !!this.down[code]; },
  pressed: function (code) { return !!this.justDown[code]; },

  /* Any of the listed codes pressed this frame. */
  pressedAny: function (codes) {
    for (let i = 0; i < codes.length; i++) if (this.justDown[codes[i]]) return true;
    return false;
  },

  /* Normalised WASD movement vector. */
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

  /* Index into DIRS of the arrow key to shoot along, or -1. */
  shootDir: function () {
    for (let i = this.arrowStack.length - 1; i >= 0; i--) {
      const code = this.arrowStack[i];
      if (this.down[code]) return ARROW_DIR[code];
    }
    return -1;
  },

  /* Called at the end of every frame to expire edge-triggered presses. */
  endFrame: function () {
    this.justDown = {};
  }
};
