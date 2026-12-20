// Procedural audio: wind noise plus worm rumble. Starts on first gesture.
export class GameAudio {
  constructor() {
    this.ctx = null; this.muted = false;
    const start = () => this._start();
    window.addEventListener("pointerdown", start);
    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyM") this.setMuted(!this.muted);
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
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = last * 0.98 + white * 0.02;
        data[i] = last * 8;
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
    } catch (err) { console.warn("[audio]", err); }
  }
  setMuted(m) {
    this.muted = !!m;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
  }
  update(speed01) {
    if (!this.ctx) return;
    const s = Number.isFinite(speed01) ? Math.min(Math.max(speed01, 0), 1) : 0;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.08 + s * 0.30, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(360 + s * 700, t, 0.2);
    this.rumbleGain.gain.setTargetAtTime(0.03 + s * 0.10, t, 0.2);
    this.rumble.frequency.setTargetAtTime(34 + s * 26, t, 0.2);
  }
}
