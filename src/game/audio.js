// Procedural audio: wind noise plus worm rumble. Starts on first gesture.
export class GameAudio {
  constructor() {
    this.ctx = null; this.muted = false; this._acc -= 0.1;
    const start = () => this._start();
    window.addEventListener("pointerdown", start);
    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyM" && !e.repeat) this.setMuted(!this.muted);
      this._start();
    });
  }
  _start() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(ctx.destination);
      // wind: filtered noise loop
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      const fade = Math.floor(ctx.sampleRate * 0.25);
      const raw = new Float32Array(len + fade);
      let last = 0;
      for (let i = 0; i < len + fade; i++) {
        const white = Math.random() * 2 - 1;
        last = last * 0.98 + white * 0.02;
        raw[i] = last * 8;
      }
      for (let i = 0; i < len; i++) data[i] = raw[i];
      for (let i = 0; i < fade; i++) {
        data[i] = raw[i] * (i / fade) + raw[len + i] * (1 - i / fade);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = "bandpass"; this.windFilter.frequency.value = 420; this.windFilter.Q.value = 0.6;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0.12;
      src.connect(this.windFilter).connect(this.windGain).connect(this.master);
      src.start();
      // rumble: low oscillator
      this.rumble = ctx.createOscillator();
      this.rumble.type = "sine"; this.rumble.frequency.value = 38;
      this.rumbleGain = ctx.createGain(); this.rumbleGain.gain.value = 0.05;
      this.rumble.connect(this.rumbleGain).connect(this.master);
      this.rumble.start();
    } catch (err) { this.ctx = null; console.warn("[audio]", err); }
  }
  setMuted(m) {
    this.muted = !!m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.03);
  }
  crunch(size01) {
    if (!this.ctx || this.muted) return;
    try {
      const ctx = this.ctx, t = ctx.currentTime;
      const len = Math.floor(ctx.sampleRate * 0.35);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = last * 0.72 + white * 0.28;
        data[i] = last * Math.pow(1 - i / len, 1.6);
      }
      const src = ctx.createBufferSource(); src.buffer = buf;
      const filt = ctx.createBiquadFilter();
      filt.type = "lowpass"; filt.frequency.value = 300 + size01 * 500;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.25 + size01 * 0.55, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      src.connect(filt).connect(gain).connect(this.master);
      src.start();
    } catch (err) { /* crunch is garnish, never break the loop */ }
  }
  update(speed01, dt) {
    if (!this.ctx || !this.windGain || !this.rumbleGain) return;
    this._acc += Number.isFinite(dt) && dt > 0 ? dt : 1 / 60;
    if (this._acc < 0.1) return;
    this._acc -= 0.1;
    const s = Number.isFinite(speed01) ? Math.min(Math.max(speed01, 0), 1) : 0;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.08 + s * 0.30, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(360 + s * 700, t, 0.2);
    this.rumbleGain.gain.setTargetAtTime(0.03 + s * 0.10, t, 0.2);
    this.rumble.frequency.setTargetAtTime(34 + s * 26, t, 0.2);
  }
}
