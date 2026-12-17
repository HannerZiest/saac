/* =========================================================================
   audio.js -- the orchestra.

   No files are loaded: every instrument is synthesised, and every bar is
   written as it plays. There are five sections (strings, brass, winds,
   harp, percussion) plus a wordless choir, all playing into a generated
   concert-hall reverb.

   Each kind of room gets its own piece in its own key, and pieces cross-fade
   when you walk between them. M mutes.

   Browsers will not let audio start until the player touches something, so
   the context is created on the first key press.
   ========================================================================= */

const SCALES = {
  minor:    [0, 2, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
  dorian:   [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  major:    [0, 2, 4, 5, 7, 9, 11],
  lydian:   [0, 2, 4, 6, 7, 9, 11],
  whole:    [0, 2, 4, 6, 8, 10]
};

/* Each piece: tempo, key, mode, a chord progression in scale degrees, and
   which sections are playing. `weight` numbers are section volumes. */
const TRACKS = {
  title: {
    bpm: 72, root: 45, scale: 'minor', prog: [0, 5, 3, 4],
    strings: 0.5, cello: 0.5, choir: 0.3, harp: 0.3, winds: 0.2,
    brass: 0, perc: 0.08, melody: 0.22, swell: true
  },
  basement: {
    bpm: 96, root: 45, scale: 'minor', prog: [0, 0, 5, 4],
    strings: 0.34, cello: 0.46, harp: 0.22, winds: 0.24,
    brass: 0.05, perc: 0.3, melody: 0.26, pizz: 0.3
  },
  caves: {
    bpm: 84, root: 43, scale: 'dorian', prog: [0, 3, 5, 3],
    strings: 0.42, cello: 0.4, harp: 0.34, winds: 0.3,
    brass: 0, perc: 0.16, melody: 0.24, choir: 0.16
  },
  catacombs: {
    bpm: 88, root: 41, scale: 'harmonic', prog: [0, 6, 4, 0],
    strings: 0.36, cello: 0.48, harp: 0.16, winds: 0.2,
    brass: 0.14, perc: 0.3, melody: 0.26, pizz: 0.22
  },
  depths: {
    bpm: 104, root: 40, scale: 'phrygian', prog: [0, 1, 0, 4],
    strings: 0.3, cello: 0.5, harp: 0.1, winds: 0.18,
    brass: 0.26, perc: 0.42, melody: 0.22
  },
  womb: {
    bpm: 76, root: 44, scale: 'minor', prog: [0, 2, 5, 3],
    strings: 0.46, cello: 0.42, choir: 0.4, harp: 0.2, winds: 0.3,
    brass: 0.06, perc: 0.2, melody: 0.2
  },
  hell: {
    bpm: 128, root: 38, scale: 'phrygian', prog: [0, 1, 5, 0],
    strings: 0.34, cello: 0.54, brass: 0.4, winds: 0.12,
    perc: 0.56, melody: 0.3, choir: 0.24
  },
  boss: {
    bpm: 136, root: 38, scale: 'harmonic', prog: [0, 0, 6, 4],
    strings: 0.4, cello: 0.6, brass: 0.5, winds: 0.16,
    perc: 0.6, melody: 0.34, choir: 0.26, drive: true
  },
  shop: {
    bpm: 112, root: 48, scale: 'major', prog: [0, 3, 4, 0],
    strings: 0.18, cello: 0.3, harp: 0.4, winds: 0.34,
    brass: 0.1, perc: 0.14, melody: 0.3, pizz: 0.44, light: true
  },
  treasure: {
    bpm: 80, root: 50, scale: 'lydian', prog: [0, 4, 3, 0],
    strings: 0.42, cello: 0.3, harp: 0.52, winds: 0.3,
    brass: 0.08, perc: 0.06, melody: 0.3, choir: 0.2, light: true
  },
  secret: {
    bpm: 68, root: 46, scale: 'whole', prog: [0, 2, 4, 2],
    strings: 0.34, cello: 0.26, harp: 0.42, winds: 0.26,
    perc: 0.04, melody: 0.2, choir: 0.24, light: true
  },
  devil: {
    bpm: 92, root: 37, scale: 'phrygian', prog: [0, 1, 0, 6],
    strings: 0.3, cello: 0.56, brass: 0.3, choir: 0.34,
    perc: 0.3, melody: 0.2, winds: 0.1
  },
  angel: {
    bpm: 66, root: 52, scale: 'lydian', prog: [0, 4, 5, 3],
    strings: 0.5, cello: 0.3, harp: 0.44, choir: 0.5, winds: 0.34,
    perc: 0.03, melody: 0.26, light: true, swell: true
  },
  gameover: {
    bpm: 56, root: 38, scale: 'minor', prog: [0, 5, 3, 0],
    strings: 0.5, cello: 0.56, choir: 0.3, winds: 0.2,
    harp: 0.12, perc: 0.05, melody: 0.14, swell: true
  },
  victory: {
    bpm: 92, root: 50, scale: 'major', prog: [0, 4, 5, 0],
    strings: 0.5, cello: 0.42, brass: 0.44, harp: 0.4, choir: 0.4,
    winds: 0.34, perc: 0.34, melody: 0.34
  }
};

const Music = {
  ctx: null,
  ready: false,
  muted: false,
  trackName: null,
  track: null,
  nextTrack: null,
  fade: 1,
  step: 0,
  bar: 0,
  nextStepTime: 0,
  volume: 0.55,
  motif: null,

  /* ---- plumbing --------------------------------------------------------- */
  init() {
    if (this.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { this.ctx = new AC(); } catch (e) { return false; }

    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(c.destination);

    /* a little bus compression so the loud bars do not clip */
    if (c.createDynamicsCompressor) {
      this.comp = c.createDynamicsCompressor();
      this.comp.threshold.value = -16;
      this.comp.ratio.value = 7;
      this.comp.attack.value = 0.005;
      this.comp.release.value = 0.2;
      this.comp.connect(this.master);
    } else {
      this.comp = this.master;
    }

    /* the hall: a decaying noise impulse makes a serviceable concert reverb */
    this.dry = c.createGain(); this.dry.gain.value = 0.78;
    this.dry.connect(this.comp);
    this.wet = c.createGain(); this.wet.gain.value = 0.42;
    if (c.createConvolver) {
      const len = Math.floor(c.sampleRate * 2.6);
      const buf = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          const t = i / len;
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6) * (1 - t * 0.2);
        }
      }
      this.verb = c.createConvolver();
      this.verb.buffer = buf;
      this.verb.connect(this.wet);
      this.wet.connect(this.comp);
    } else {
      this.verb = null;
    }

    this.ready = true;
    this.nextStepTime = c.currentTime + 0.1;
    return true;
  },

  unlock() {
    if (!this.init()) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, t, 0.08);
    }
    return this.muted;
  },

  /* ---- what is playing --------------------------------------------------- */
  setTrack(name, immediate) {
    if (!TRACKS[name] || name === this.trackName) return;
    if (immediate || !this.trackName) {
      this.trackName = name;
      this.track = TRACKS[name];
      this.nextTrack = null;
      this.fade = 1;
      this.bar = 0; this.step = 0;
      this.motif = null;
    } else {
      this.nextTrack = name;      // takes over on the next beat
    }
  },

  /* What a room should sound like. */
  trackForRoom(game) {
    if (game.state === 'title') return 'title';
    if (game.state === 'gameover') return 'gameover';
    if (game.state === 'victory') return 'victory';
    const r = game.room;
    if (!r) return 'basement';
    if (r.type === ROOM_BOSS && r.enemies.some(function (e) { return e.isBoss; })) return 'boss';
    if (r.type === ROOM_SHOP) return 'shop';
    if (r.type === ROOM_TREASURE) return 'treasure';
    if (r.type === ROOM_SECRET) return 'secret';
    if (r.type === ROOM_DEVIL) return 'devil';
    if (r.type === ROOM_ANGEL) return 'angel';
    return (game.theme && TRACKS[game.theme.id]) ? game.theme.id : 'basement';
  },

  /* ---- the scheduler ------------------------------------------------------
     Steps are sixteenths. Everything for the next fifth of a second is
     written ahead of time, which is the only way to keep it in tempo. */
  update(game) {
    if (!this.ready || !this.track) return;
    const c = this.ctx;
    if (c.state === 'suspended') return;

    const spb = 60 / this.track.bpm;
    const stepDur = spb / 4;
    const horizon = c.currentTime + 0.22;
    let guard = 0;

    while (this.nextStepTime < horizon && guard++ < 48) {
      this.playStep(this.nextStepTime, game);
      this.nextStepTime += stepDur;
      this.step++;
      if (this.step >= 16) { this.step = 0; this.bar++; }
      /* a queued piece takes over on the next beat, so the change lands in
         time with what was already playing rather than a bar later */
      if (this.nextTrack && this.step % 4 === 0) {
        this.trackName = this.nextTrack;
        this.track = TRACKS[this.nextTrack];
        this.nextTrack = null;
        this.bar = 0;
        this.step = 0;
        this.motif = null;
      }
    }
  },

  /* ---- writing a bar ------------------------------------------------------ */
  playStep(t, game) {
    const tr = this.track;
    const scale = SCALES[tr.scale];
    const degree = tr.prog[this.bar % tr.prog.length];
    const root = tr.root + scale[degree % scale.length] + (degree >= scale.length ? 12 : 0);
    const chord = [root, root + this.interval(scale, degree, 2), root + this.interval(scale, degree, 4)];
    const s = this.step;
    const bars = this.bar;
    const intensity = tr.drive ? 1 : (tr.light ? 0.75 : 0.9);

    /* --- low strings: the floor everything else stands on --- */
    if (tr.cello && s === 0) {
      this.string(t, root - 24, 60 / tr.bpm * 4 * 0.98, tr.cello, 0.22);
      if (tr.drive) this.string(t, root - 12, 60 / tr.bpm * 2, tr.cello * 0.5, 0.18);
    }
    if (tr.cello && tr.drive && (s === 8 || s === 12)) {
      this.string(t, root - 24, 0.3, tr.cello * 0.7, 0.02);
    }

    /* --- the string section holds the chord --- */
    if (tr.strings && s === 0) {
      const hold = 60 / tr.bpm * 4 * (tr.swell ? 1.1 : 0.9);
      for (let i = 0; i < chord.length; i++) {
        this.string(t + i * 0.012, chord[i], hold, tr.strings * (i ? 0.8 : 1),
          tr.swell ? 0.9 : 0.35);
      }
    }

    /* --- brass: weight on the downbeat, stabs off it --- */
    if (tr.brass) {
      if (s === 0) this.brass(t, root - 12, 0.7, tr.brass);
      if (s === 6 && (bars % 2 === 1)) this.brass(t, chord[2], 0.3, tr.brass * 0.7);
      if (tr.drive && s === 14) this.brass(t, root, 0.22, tr.brass * 0.55);
    }

    /* --- choir: wordless, slow, two notes --- */
    if (tr.choir && s === 0 && bars % 2 === 0) {
      const hold = 60 / tr.bpm * 8;
      this.choirNote(t, chord[0] + 12, hold, tr.choir);
      this.choirNote(t + 0.08, chord[2] + 12, hold * 0.9, tr.choir * 0.7);
    }

    /* --- harp: a rolled arpeggio up the chord --- */
    if (tr.harp && (s === 0 || s === 8)) {
      for (let i = 0; i < 5; i++) {
        const n = chord[i % 3] + (i >= 3 ? 12 : 0) + 12;
        this.pluck(t + i * 0.055, n, tr.harp * (1 - i * 0.1), 1.1);
      }
    }

    /* --- pizzicato strings keep the pulse in lighter rooms --- */
    if (tr.pizz && s % 4 === 0) {
      this.pluck(t, chord[(s / 4) % 3] + (s === 8 ? 12 : 0), tr.pizz * 0.8, 0.28);
    }

    /* --- woodwind counterline --- */
    if (tr.winds && (s === 4 || s === 10 || (s === 14 && bars % 2))) {
      const n = chord[(s === 4 ? 1 : 2) % 3] + 12;
      this.wind(t, n, s === 10 ? 0.5 : 0.34, tr.winds);
    }

    /* --- the tune itself --- */
    if (tr.melody) this.playMelody(t, s, bars, scale, root, tr, intensity);

    /* --- percussion --- */
    if (tr.perc) {
      if (s === 0) this.timpani(t, root - 36, tr.perc);
      if (tr.drive && s === 8) this.timpani(t, root - 36, tr.perc * 0.8);
      if ((s === 4 || s === 12) && tr.perc > 0.2) this.snare(t, tr.perc * 0.5);
      if (tr.drive && s % 2 === 1) this.tick(t, tr.perc * 0.12);
      if (s === 0 && bars % 8 === 0 && tr.perc > 0.3) this.cymbal(t, tr.perc * 0.5);
    }
  },

  /* A short motif, repeated and transposed, so it sounds composed rather
     than merely random. */
  playMelody(t, s, bars, scale, root, tr, intensity) {
    if (!this.motif) {
      this.motif = [];
      let d = 0;
      for (let i = 0; i < 8; i++) {
        d += randInt(-2, 2);
        d = clamp(d, -3, 6);
        this.motif.push({ deg: d, on: Math.random() < 0.72, oct: Math.random() < 0.18 ? 12 : 0 });
      }
    }
    const slot = (s / 2) | 0;
    if (s % 2 !== 0) return;
    const m = this.motif[(slot + (bars % 2) * 8) % this.motif.length];
    if (!m.on) return;
    const lift = (bars % 4 === 3) ? 2 : 0;
    const n = root + 12 + this.interval(scale, 0, m.deg + lift) + m.oct;
    this.wind(t, n, 0.26, tr.melody * intensity * (slot === 0 ? 1.15 : 0.9));
  },

  interval(scale, degree, steps) {
    const i = degree + steps;
    const oct = Math.floor(i / scale.length) * 12;
    return scale[((i % scale.length) + scale.length) % scale.length] - scale[degree % scale.length] + oct;
  },

  /* ---- the instruments ----------------------------------------------------
     Each one is a couple of oscillators, a filter and an envelope, sent to
     the dry bus and to the hall. */
  freq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); },

  voice(t, type, freq, dur, vol, opts) {
    const c = this.ctx;
    if (!c || vol <= 0.001) return;
    const o = c.createOscillator();
    const g = c.createGain();
    const f = c.createBiquadFilter();
    const p = opts || {};

    o.type = type;
    o.frequency.value = freq;
    if (p.detune) o.detune.value = p.detune;

    f.type = 'lowpass';
    f.frequency.value = p.cutoff || 2600;
    f.Q.value = p.q || 0.8;
    if (p.sweep) {
      f.frequency.setValueAtTime(p.cutoff || 2600, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(140, (p.cutoff || 2600) * 0.3), t + dur);
    }

    const a = p.attack === undefined ? 0.01 : p.attack;
    const rel = p.release === undefined ? 0.2 : p.release;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + a + 0.001);
    if (p.sustain !== undefined) {
      g.gain.setValueAtTime(Math.max(0.0002, vol), t + a + 0.001);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, vol * p.sustain), t + dur);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);

    o.connect(f); f.connect(g);
    g.connect(this.dry);
    if (this.verb) {
      const send = c.createGain();
      send.gain.value = p.send === undefined ? 0.5 : p.send;
      g.connect(send); send.connect(this.verb);
    }
    o.start(t);
    o.stop(t + dur + rel + 0.05);
  },

  /* bowed strings: three detuned saws, slow on and slow off */
  string(t, midi, dur, vol, attack) {
    const f = this.freq(midi);
    const v = vol * 0.16;
    this.voice(t, 'sawtooth', f, dur, v, { detune: -7, attack: attack, release: 0.6, cutoff: 1500, sustain: 0.8, send: 0.7 });
    this.voice(t, 'sawtooth', f, dur, v * 0.8, { detune: 8, attack: attack * 1.2, release: 0.7, cutoff: 1300, sustain: 0.8, send: 0.7 });
    this.voice(t, 'triangle', f * 0.5, dur, v * 0.5, { attack: attack, release: 0.5, cutoff: 900, sustain: 0.9, send: 0.5 });
  },

  /* brass: bright, hard front, filter closing as it decays */
  brass(t, midi, dur, vol) {
    const f = this.freq(midi);
    this.voice(t, 'sawtooth', f, dur, vol * 0.13, { attack: 0.03, release: 0.25, cutoff: 3200, sweep: true, q: 3, send: 0.45 });
    this.voice(t, 'square', f, dur, vol * 0.05, { detune: 6, attack: 0.04, release: 0.2, cutoff: 1800, send: 0.4 });
  },

  /* woodwind / solo line: soft triangle with a touch of breath */
  wind(t, midi, dur, vol) {
    const f = this.freq(midi);
    this.voice(t, 'triangle', f, dur, vol * 0.2, { attack: 0.03, release: 0.3, cutoff: 2600, send: 0.6 });
    this.voice(t, 'sine', f * 2, dur * 0.6, vol * 0.04, { attack: 0.02, release: 0.2, send: 0.6 });
  },

  /* harp and pizzicato: struck, no sustain */
  pluck(t, midi, vol, dur) {
    const f = this.freq(midi);
    this.voice(t, 'triangle', f, dur * 0.3, vol * 0.2, { attack: 0.002, release: dur, cutoff: 3400, send: 0.65 });
    this.voice(t, 'sine', f * 2, dur * 0.18, vol * 0.07, { attack: 0.002, release: dur * 0.5, send: 0.6 });
  },

  /* a wordless choir: stacked sines through a vowel-ish peak */
  choirNote(t, midi, dur, vol) {
    const f = this.freq(midi);
    this.voice(t, 'sine', f, dur, vol * 0.12, { attack: 0.5, release: 1.2, cutoff: 1200, send: 0.9 });
    this.voice(t, 'sine', f * 1.005, dur, vol * 0.1, { attack: 0.6, release: 1.2, cutoff: 1000, send: 0.9 });
    this.voice(t, 'triangle', f * 2, dur * 0.8, vol * 0.03, { attack: 0.7, release: 1, cutoff: 1800, q: 4, send: 0.9 });
  },

  /* ---- percussion ---- */
  noise(t, dur, vol, cutoff, type, send) {
    const c = this.ctx;
    if (!c || vol <= 0.001) return;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = type || 'bandpass';
    f.frequency.value = cutoff;
    f.Q.value = 0.9;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.dry);
    if (this.verb) {
      const s = c.createGain(); s.gain.value = send === undefined ? 0.35 : send;
      g.connect(s); s.connect(this.verb);
    }
    src.start(t);
  },

  timpani(t, midi, vol) {
    const c = this.ctx;
    if (!c) return;
    const f = this.freq(midi);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f * 1.9, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
    g.gain.setValueAtTime(vol * 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g); g.connect(this.dry);
    if (this.verb) { const s = c.createGain(); s.gain.value = 0.5; g.connect(s); s.connect(this.verb); }
    o.start(t); o.stop(t + 0.75);
    this.noise(t, 0.05, vol * 0.12, 220, 'lowpass', 0.3);
  },

  snare(t, vol) { this.noise(t, 0.14, vol * 0.2, 1900, 'bandpass', 0.45); },
  tick(t, vol) { this.noise(t, 0.03, vol * 0.3, 6200, 'highpass', 0.2); },
  cymbal(t, vol) { this.noise(t, 1.1, vol * 0.1, 7000, 'highpass', 0.8); },

  /* ---- one-off stings, for moments the music should notice --------------- */
  sting(kind) {
    if (!this.ready || this.muted) return;
    const c = this.ctx;
    if (!c || c.state === 'suspended') return;
    const t = c.currentTime + 0.01;
    switch (kind) {
      case 'item':
        [0, 4, 7, 12].forEach((n, i) => this.pluck(t + i * 0.06, 72 + n, 0.5, 1.3));
        break;
      case 'secret':
        [0, 2, 4, 6, 8].forEach((n, i) => this.pluck(t + i * 0.05, 70 + n, 0.4, 1.6));
        break;
      case 'hurt':
        this.brass(t, 33, 0.3, 0.5);
        this.noise(t, 0.12, 0.08, 400, 'lowpass', 0.3);
        break;
      case 'death':
        [0, -2, -5, -12].forEach((n, i) => this.string(t + i * 0.16, 45 + n, 1.2, 0.6, 0.02));
        this.timpani(t, 26, 0.7);
        break;
      case 'boss':
        this.brass(t, 38, 0.9, 0.9);
        this.brass(t + 0.02, 45, 0.9, 0.6);
        this.timpani(t, 26, 0.9);
        this.cymbal(t, 0.5);
        break;
      case 'wanted':
        [0, 3, 7].forEach((n, i) => this.brass(t + i * 0.1, 46 + n, 0.3, 0.45));
        break;
      case 'coin':
        this.pluck(t, 88, 0.3, 0.5);
        this.pluck(t + 0.05, 95, 0.22, 0.5);
        break;
      case 'descend':
        [12, 7, 4, 0].forEach((n, i) => this.pluck(t + i * 0.07, 60 + n, 0.45, 1.2));
        this.timpani(t + 0.3, 26, 0.6);
        break;
    }
  }
};

/* Create the context on the player's first keystroke, which is the earliest
   moment a browser will allow it. */
(function () {
  if (typeof window === 'undefined' || !window.addEventListener) return;
  const wake = function () {
    Music.unlock();
    window.removeEventListener('keydown', wake);
    window.removeEventListener('pointerdown', wake);
  };
  window.addEventListener('keydown', wake);
  window.addEventListener('pointerdown', wake);
})();
