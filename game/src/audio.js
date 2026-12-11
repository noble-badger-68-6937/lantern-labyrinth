// All sound is synthesised with WebAudio — no files, no network.
// A soft night-garden pad, footsteps, shard chimes, sentry warnings.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.padNodes = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startPad();
  }

  startPad() {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0.035;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 620;
    for (const freq of [110, 164.8, 220, 277.2]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle'; osc.frequency.value = freq;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07 + freq / 4000;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 2.2;
      lfo.connect(lfoGain); lfoGain.connect(osc.frequency);
      osc.connect(filter); osc.start(); lfo.start();
    }
    filter.connect(gain); gain.connect(this.master);
    this.padNodes = gain;
  }

  tone(freq, dur = 0.16, type = 'sine', vol = 0.22, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  noise(dur = 0.2, vol = 0.18, freq = 900) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq;
    const gain = ctx.createGain(); gain.gain.value = vol;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start();
  }

  click() { this.tone(660, 0.07, 'triangle', 0.14); }
  step() { this.noise(0.05, 0.035, 420); }
  bump() { this.tone(120, 0.09, 'sine', 0.16, 80); }
  shard(n) { [880, 1174, 1568].forEach((f, i) => this.tone(f * (1 + n * 0.06), 0.34, 'sine', 0.2, null, i * 0.07)); }
  oil() { this.tone(520, 0.18, 'triangle', 0.16, 780); }
  flare() { this.noise(0.45, 0.16, 1800); this.tone(1046, 0.5, 'sine', 0.12, 1568); }
  chalk() { this.noise(0.06, 0.07, 2400); }
  warn() { this.tone(233, 0.16, 'sawtooth', 0.08, 196); }
  hurt() { this.tone(220, 0.3, 'sawtooth', 0.2, 110); this.noise(0.22, 0.16, 500); }
  unlock() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.2, null, i * 0.1)); }
  win() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.6, 'triangle', 0.22, null, i * 0.13)); }
  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.2, null, i * 0.16)); }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
