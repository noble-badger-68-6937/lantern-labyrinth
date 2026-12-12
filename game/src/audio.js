// Synthesised sound: no audio files, just oscillators and filtered noise.
// The context is created on the first user gesture, as browsers require.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.padStarted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    this.startPad();
    return true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  // A quiet night pad: four slow triangle tones breathing under the game.
  startPad() {
    if (!this.ctx || this.padStarted) return;
    this.padStarted = true;
    const padGain = this.ctx.createGain();
    padGain.gain.value = 0.045;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 720;
    padGain.connect(filter);
    filter.connect(this.master);
    for (const freq of [110, 164.8, 220, 277.2]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const voice = this.ctx.createGain();
      voice.gain.value = 0.25;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.05 + freq / 4000;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 0.12;
      lfo.connect(lfoGain);
      lfoGain.connect(voice.gain);
      osc.connect(voice);
      voice.connect(padGain);
      osc.start();
      lfo.start();
    }
  }

  tone(freq, { type = 'sine', dur = 0.18, vol = 0.2, delay = 0, slideTo = null } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.12, vol = 0.12, delay = 0, freq = 900, q = 0.8, type = 'bandpass' } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t0);
  }

  play(event, detail = 0) {
    if (!this.ctx || this.muted) return;
    switch (event) {
      case 'click':
        this.tone(660, { type: 'triangle', dur: 0.09, vol: 0.14 });
        break;
      case 'step':
        this.noise({ dur: 0.07, vol: 0.045, freq: 480 + Math.random() * 240, q: 1.2 });
        break;
      case 'bump':
        this.tone(96, { type: 'sine', dur: 0.13, vol: 0.16, slideTo: 62 });
        this.noise({ dur: 0.08, vol: 0.05, freq: 300, type: 'lowpass' });
        break;
      case 'shard': {
        // The chime climbs a step with every shard gathered.
        const base = 740 * Math.pow(1.122, detail);
        this.tone(base, { type: 'sine', dur: 0.34, vol: 0.2 });
        this.tone(base * 1.5, { type: 'sine', dur: 0.4, vol: 0.14, delay: 0.07 });
        this.tone(base * 2, { type: 'triangle', dur: 0.46, vol: 0.1, delay: 0.14 });
        break;
      }
      case 'oil':
        this.tone(392, { type: 'triangle', dur: 0.16, vol: 0.14 });
        this.tone(587, { type: 'triangle', dur: 0.22, vol: 0.14, delay: 0.08 });
        break;
      case 'flare':
        this.noise({ dur: 0.5, vol: 0.16, freq: 1600, q: 0.6 });
        this.tone(523, { type: 'sine', dur: 0.5, vol: 0.08, slideTo: 1046 });
        break;
      case 'chalk':
        this.noise({ dur: 0.16, vol: 0.09, freq: 2600, q: 2.2 });
        break;
      case 'warn':
        this.tone(1180, { type: 'square', dur: 0.11, vol: 0.055 });
        this.tone(1180, { type: 'square', dur: 0.11, vol: 0.055, delay: 0.15 });
        break;
      case 'hurt':
        this.tone(220, { type: 'sawtooth', dur: 0.28, vol: 0.14, slideTo: 110 });
        this.noise({ dur: 0.2, vol: 0.1, freq: 700, q: 0.7 });
        break;
      case 'unlock':
        for (const [i, freq] of [523, 659, 784, 1046].entries()) {
          this.tone(freq, { type: 'triangle', dur: 0.42, vol: 0.16, delay: i * 0.1 });
        }
        this.noise({ dur: 0.35, vol: 0.05, freq: 3400, q: 3, delay: 0.05 });
        break;
      case 'win':
        for (const [i, freq] of [523, 659, 784, 1046, 784, 1046, 1318].entries()) {
          this.tone(freq, { type: 'triangle', dur: 0.55, vol: 0.17, delay: i * 0.13 });
        }
        this.tone(262, { type: 'sine', dur: 1.2, vol: 0.1, delay: 0.1 });
        break;
      case 'lose':
        for (const [i, freq] of [392, 330, 262, 196].entries()) {
          this.tone(freq, { type: 'triangle', dur: 0.6, vol: 0.15, delay: i * 0.2 });
        }
        break;
      default:
        break;
    }
  }
}
