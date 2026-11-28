// All sound is synthesized at runtime: no samples, no network.
export class Soundscape {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.ready = false;
    this.muted = false;
    this.lastStep = 0;
  }

  unlock() {
    if (this.ready) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 22;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    const master = ctx.createGain();
    master.gain.value = 0.62;
    comp.connect(master);
    master.connect(ctx.destination);
    this.master = comp;
    this.out = master;

    // Shared noise buffer.
    const len = Math.floor(ctx.sampleRate * 1.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    this.noise = buf;
    this.ready = true;
    this.startPad();
  }

  startPad() {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(0.055, t + 3.5);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.6;
    g.connect(filter);
    filter.connect(this.master);
    for (const [freq, det, type] of [[55, 0.3, 'sine'], [82.5, -0.4, 'triangle'], [110, 0.7, 'sine']]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = det;
      const og = ctx.createGain();
      og.gain.value = freq === 110 ? 0.22 : 0.4;
      osc.connect(og); og.connect(g);
      osc.start(t);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.06 + Math.random() * 0.05;
      const lg = ctx.createGain();
      lg.gain.value = 2.2;
      lfo.connect(lg); lg.connect(osc.frequency);
      lfo.start(t);
    }
  }

  now() { return this.ctx ? this.ctx.currentTime : 0; }

  noiseBurst({ dur = 0.15, freq = 1200, q = 0.8, gain = 0.4, sweepTo = null, type = 'bandpass', delay = 0, attack = 0.005 }) {
    if (!this.ready) return;
    const ctx = this.ctx, t = this.now() + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.5;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t + dur);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter); filter.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  tone({ freq = 440, to = null, dur = 0.2, type = 'sine', gain = 0.16, delay = 0, attack = 0.006 }) {
    if (!this.ready) return;
    const ctx = this.ctx, t = this.now() + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.03);
  }

  footstep(soft = false) {
    if (!this.ready) return;
    const t = this.now();
    if (t - this.lastStep < 0.13) return;
    this.lastStep = t;
    this.noiseBurst({ dur: 0.07, freq: 780 + Math.random() * 500, q: 1.4, gain: soft ? 0.11 : 0.2, sweepTo: 220, type: 'bandpass' });
    this.tone({ freq: 110 + Math.random() * 30, to: 62, dur: 0.09, type: 'sine', gain: 0.07 });
  }

  jump() {
    this.noiseBurst({ dur: 0.16, freq: 500, sweepTo: 1900, q: 0.7, gain: 0.1, type: 'bandpass' });
  }

  land(power = 1) {
    if (!this.ready) return;
    this.noiseBurst({ dur: 0.22, freq: 380, sweepTo: 90, q: 0.6, gain: 0.22 * Math.min(1, power / 12), type: 'lowpass' });
    this.tone({ freq: 88, to: 44, dur: 0.3, type: 'sine', gain: 0.16 });
  }

  mine(blockName = '') {
    if (!this.ready) return;
    const resonant = /Obsidian|Zenith|Ore|Trim/i.test(blockName);
    this.noiseBurst({ dur: 0.13, freq: resonant ? 2400 : 1400, sweepTo: 260, q: 1.1, gain: 0.34, type: 'bandpass' });
    this.tone({ freq: resonant ? 300 : 190, to: 58, dur: 0.16, type: 'triangle', gain: 0.16 });
    if (resonant) this.tone({ freq: 1750, to: 900, dur: 0.34, type: 'sine', gain: 0.09, delay: 0.02 });
  }

  place() {
    if (!this.ready) return;
    this.noiseBurst({ dur: 0.09, freq: 620, sweepTo: 180, q: 0.7, gain: 0.22, type: 'lowpass' });
    this.tone({ freq: 150, to: 92, dur: 0.11, type: 'sine', gain: 0.12 });
  }

  deny() {
    this.tone({ freq: 150, to: 90, dur: 0.18, type: 'square', gain: 0.05 });
  }

  invert(up = true) {
    if (!this.ready) return;
    const ctx = this.ctx, t = this.now();
    // Deep sci-fi warp: a filtered noise swell plus a falling sub tone.
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(up ? 180 : 2200, t);
    filter.frequency.exponentialRampToValueAtTime(up ? 3400 : 140, t + 0.85);
    filter.frequency.exponentialRampToValueAtTime(up ? 260 : 1900, t + 1.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.42, t + 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    src.connect(filter); filter.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + 1.7);
    this.tone({ freq: up ? 240 : 90, to: up ? 58 : 300, dur: 1.3, type: 'sine', gain: 0.2 });
    this.tone({ freq: up ? 480 : 140, to: up ? 120 : 620, dur: 1.1, type: 'triangle', gain: 0.07, delay: 0.05 });
    this.noiseBurst({ dur: 0.5, freq: 3200, sweepTo: 400, q: 0.5, gain: 0.16, type: 'bandpass', delay: 0.9 });
  }

  shard() {
    if (!this.ready) return;
    [880, 1320, 1760].forEach((f, i) => this.tone({ freq: f, dur: 0.5, type: 'sine', gain: 0.12, delay: i * 0.055 }));
    this.tone({ freq: 220, to: 440, dur: 0.4, type: 'triangle', gain: 0.08 });
    this.noiseBurst({ dur: 0.35, freq: 4200, sweepTo: 2200, q: 0.8, gain: 0.12, type: 'bandpass', delay: 0.02 });
  }

  fanfare() {
    if (!this.ready) return;
    const notes = [392.0, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.tone({ freq: f, dur: 0.9, type: 'triangle', gain: 0.14, delay: i * 0.14 });
      this.tone({ freq: f * 2, dur: 0.6, type: 'sine', gain: 0.05, delay: i * 0.14 + 0.02 });
      this.tone({ freq: f / 2, dur: 1.1, type: 'sine', gain: 0.09, delay: i * 0.14 });
    });
    this.noiseBurst({ dur: 1.4, freq: 5200, sweepTo: 700, q: 0.6, gain: 0.1, type: 'bandpass' });
  }

  victory() {
    if (!this.ready) return;
    this.tone({ freq: 60, to: 34, dur: 2.2, type: 'sine', gain: 0.3 });
    this.noiseBurst({ dur: 2.0, freq: 300, sweepTo: 3600, q: 0.5, gain: 0.18, type: 'bandpass' });
    this.fanfare();
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone({ freq: f, dur: 1.8, type: 'triangle', gain: 0.07, delay: 1.0 + i * 0.09 });
    });
  }
}
