const NOTE = {
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  G4: 392.0,
  A4: 440.0,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  G5: 783.99,
  A5: 880.0,
  B5: 987.77,
  C6: 1046.5,
  D6: 1174.66,
  E6: 1318.51,
  G6: 1567.98,
  A6: 1760.0,
};

const SOUND_LENGTH = {
  capture: 0.28,
  'rare-capture': 0.75,
  discovery: 0.7,
  unlock: 1.05,
  complete: 1.9,
  locked: 0.24,
  ui: 0.12,
  pause: 0.2,
  gate: 0.32,
};

const MIN_INTERVAL = {
  capture: 0.055,
  ui: 0.03,
  gate: 0.15,
  locked: 0.25,
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.volume = 0.5;
    this._last = Object.create(null);
    this._captureIndex = 0;
    this._unavailable = false;
  }

  unlock() {
    if (this._unavailable) return false;
    if (!this.ctx) {
      const Ctor = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!Ctor) {
        this._unavailable = true;
        return false;
      }
      try {
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        this.master.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
        this.master = null;
        this._unavailable = true;
        return false;
      }
    }
    if (this.ctx.state === 'suspended') {
      try {
        const resumed = this.ctx.resume();
        if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
      } catch {
        return false;
      }
    }
    return true;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (!this.ctx || !this.master) return;
    try {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, now, 0.025);
    } catch {
      try {
        this.master.gain.value = this.muted ? 0 : this.volume;
      } catch {
        // Audio graph unavailable; nothing else to do.
      }
    }
  }

  _tone({ freq, delay = 0, duration = 0.16, type = 'sine', gain = 0.2, slideTo = null, attack = 0.012 }) {
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), start);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + duration);
    }
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + Math.min(attack, duration * 0.5));
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.04);
  }

  play(name) {
    if (this.muted || !this.ctx || !this.master) return false;
    if (!Object.prototype.hasOwnProperty.call(SOUND_LENGTH, name)) return false;
    try {
      const now = this.ctx.currentTime;
      const minInterval = MIN_INTERVAL[name] ?? 0;
      if (minInterval > 0 && this._last[name] !== undefined && now - this._last[name] < minInterval) {
        return false;
      }
      this._last[name] = now;

      switch (name) {
        case 'capture': {
          const ladder = [NOTE.C6, NOTE.D6, NOTE.E6, NOTE.G6, NOTE.A6];
          const pitch = ladder[this._captureIndex % ladder.length];
          this._captureIndex += 1;
          this._tone({ freq: pitch * 0.62, slideTo: pitch, duration: 0.13, type: 'sine', gain: 0.22, attack: 0.008 });
          this._tone({ freq: pitch * 1.5, delay: 0.035, duration: 0.09, type: 'triangle', gain: 0.07 });
          this._tone({ freq: pitch * 0.3, delay: 0, duration: 0.06, type: 'sine', gain: 0.12, slideTo: pitch * 0.22 });
          break;
        }
        case 'rare-capture': {
          const arpeggio = [NOTE.E5, NOTE.G5, NOTE.B5, NOTE.E6, NOTE.G6];
          arpeggio.forEach((freq, index) => {
            this._tone({ freq, delay: index * 0.065, duration: 0.28, type: 'triangle', gain: 0.16 });
            this._tone({ freq: freq * 2, delay: index * 0.065, duration: 0.18, type: 'sine', gain: 0.05 });
          });
          this._tone({ freq: NOTE.E5 / 2, delay: 0.05, duration: 0.55, type: 'sine', gain: 0.12 });
          break;
        }
        case 'discovery': {
          [NOTE.G5, NOTE.C6, NOTE.E6].forEach((freq, index) => {
            this._tone({ freq, delay: index * 0.1, duration: 0.36, type: 'triangle', gain: 0.15, attack: 0.015 });
          });
          this._tone({ freq: NOTE.C5, delay: 0.2, duration: 0.5, type: 'sine', gain: 0.1 });
          break;
        }
        case 'unlock': {
          const melody = [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6];
          melody.forEach((freq, index) => {
            this._tone({ freq, delay: index * 0.085, duration: 0.42, type: 'triangle', gain: 0.16, attack: 0.015 });
            this._tone({ freq: freq * 0.5, delay: index * 0.085, duration: 0.3, type: 'sine', gain: 0.08 });
          });
          this._tone({ freq: NOTE.C4, delay: 0.42, duration: 0.6, type: 'sine', gain: 0.16 });
          this._tone({ freq: NOTE.G4, delay: 0.42, duration: 0.6, type: 'sine', gain: 0.1 });
          break;
        }
        case 'complete': {
          const fanfare = [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6, NOTE.C6 * 2];
          fanfare.forEach((freq, index) => {
            this._tone({ freq, delay: index * 0.115, duration: 0.5, type: 'triangle', gain: 0.16, attack: 0.015 });
            this._tone({ freq: freq * 1.5, delay: index * 0.115, duration: 0.3, type: 'sine', gain: 0.05 });
          });
          [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.C5].forEach((freq) => {
            this._tone({ freq, delay: 0.84, duration: 1.05, type: 'sine', gain: 0.1, attack: 0.04 });
          });
          this._tone({ freq: NOTE.C6 * 2, delay: 1.1, duration: 0.5, type: 'sine', gain: 0.07 });
          break;
        }
        case 'locked': {
          this._tone({ freq: 170, slideTo: 120, duration: 0.12, type: 'triangle', gain: 0.22 });
          this._tone({ freq: 140, slideTo: 100, delay: 0.085, duration: 0.13, type: 'triangle', gain: 0.17 });
          break;
        }
        case 'ui': {
          this._tone({ freq: NOTE.A5, slideTo: NOTE.C6, duration: 0.07, type: 'sine', gain: 0.08 });
          break;
        }
        case 'gate': {
          this._tone({ freq: NOTE.G5, slideTo: NOTE.C6, duration: 0.12, type: 'sine', gain: 0.08 });
          this._tone({ freq: NOTE.E5, delay: 0.04, duration: 0.16, type: 'triangle', gain: 0.05 });
          break;
        }
        case 'pause': {
          this._tone({ freq: NOTE.C5, slideTo: NOTE.G4, duration: 0.16, type: 'sine', gain: 0.12 });
          break;
        }
        default:
          return false;
      }
      return true;
    } catch {
      return false;
    }
  }
}
