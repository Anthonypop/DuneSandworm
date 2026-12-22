// Procedural audio: wind noise, worm rumble, and material-aware impact shatters.
// Starts on first user gesture; pre-allocates reusable noise buffer once.
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._acc = 0;
    this._impactBuf = null;
    this._lastImpactMs = -1e9;
    this._activeImpacts = 0;
    if (typeof window !== "undefined") {
      const start = () => this._start();
      window.addEventListener("pointerdown", start);
      window.addEventListener("keydown", (e) => {
        if (e.code === "KeyM" && !e.repeat) this.setMuted(!this.muted);
        this._start();
      });
    }
  }

  _start() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(ctx.destination);

      // Pre-allocate 1 s white-noise buffer once for zero-alloc impact synthesis
      const impactLen = ctx.sampleRate;
      const impactBuf = ctx.createBuffer(1, impactLen, ctx.sampleRate);
      const impactData = impactBuf.getChannelData(0);
      for (let i = 0; i < impactLen; i++) {
        impactData[i] = Math.random() * 2 - 1;
      }
      this._impactBuf = impactBuf;

      // Wind: filtered noise loop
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
      src.buffer = buf;
      src.loop = true;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = "bandpass";
      this.windFilter.frequency.value = 420;
      this.windFilter.Q.value = 0.6;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0.12;
      src.connect(this.windFilter).connect(this.windGain).connect(this.master);
      src.start();

      // Rumble: low oscillator
      this.rumble = ctx.createOscillator();
      this.rumble.type = "sine";
      this.rumble.frequency.value = 38;
      this.rumbleGain = ctx.createGain();
      this.rumbleGain.gain.value = 0.05;
      this.rumble.connect(this.rumbleGain).connect(this.master);
      this.rumble.start();
    } catch (err) {
      this.ctx = null;
      console.warn("[audio]", err);
    }
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.03);
    }
  }

  /**
   * Procedural obstacle destruction shatter sound.
   * Zero runtime AudioBuffer allocations; rate-limited to 60 ms & max 3 overlapping.
   * @param {"rock"|"ruin"|"metal"|"crystal"|"bone"|"monolith"} matKind
   * @param {number} [intensity]
   */
  impact(matKind, intensity = 1) {
    if (this.muted || !this.ctx || !this.master || !this._impactBuf) return;
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (nowMs - this._lastImpactMs < 60) return;
    if (this._activeImpacts >= 3) return;

    this._lastImpactMs = nowMs;
    this._activeImpacts++;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const amp = Math.min(Math.max(Number.isFinite(intensity) ? intensity : 1, 0.25), 1.6);

    // 1. Deep sub-bass impact thud (95 -> 26 Hz sine drop)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(95, t);
    subOsc.frequency.exponentialRampToValueAtTime(26, t + 0.24);
    subGain.gain.setValueAtTime(0.001, t);
    subGain.gain.linearRampToValueAtTime(0.42 * amp, t + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
    subOsc.connect(subGain).connect(this.master);
    subOsc.start(t);
    subOsc.stop(t + 0.36);

    const playNoiseBurst = (delay, dur, freq, q, gainPeak, filterType = "bandpass") => {
      const src = ctx.createBufferSource();
      src.buffer = this._impactBuf;
      const flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.setValueAtTime(freq, t + delay);
      flt.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0008, t + delay);
      g.gain.linearRampToValueAtTime(gainPeak * amp, t + delay + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, t + delay + dur);
      src.connect(flt).connect(g).connect(this.master);
      const offset = Math.random() * Math.max(0.05, 0.95 - dur);
      src.start(t + delay, offset, dur + 0.02);
      return src;
    };

    let tailNode = subOsc;

    if (matKind === "metal") {
      // Metallic hull crunch + ringing high-Q bandpass clang
      playNoiseBurst(0, 0.28, 1380, 9.5, 0.28);
      tailNode = playNoiseBurst(0.025, 0.38, 2240, 11.0, 0.20);
      playNoiseBurst(0.01, 0.20, 480, 1.5, 0.26);
      for (const [f0, f1, dur, lv] of [[410, 382, 0.36, 0.12], [1160, 1090, 0.30, 0.08]]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(f0, t);
        osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
        g.gain.setValueAtTime(lv * amp, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
        osc.connect(g).connect(this.master);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      }
    } else if (matKind === "crystal") {
      // High crystalline chime triad + sharp crackle
      playNoiseBurst(0, 0.16, 3600, 1.2, 0.26, "highpass");
      const freqs = [1760, 2217.5, 2637];
      for (let i = 0; i < freqs.length; i++) {
        const delay = i * 0.022;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freqs[i] * (0.98 + Math.random() * 0.04), t + delay);
        g.gain.setValueAtTime(0.001, t + delay);
        g.gain.linearRampToValueAtTime((0.14 - i * 0.02) * amp, t + delay + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, t + delay + 0.42);
        osc.connect(g).connect(this.master);
        osc.start(t + delay);
        osc.stop(t + delay + 0.44);
        tailNode = osc;
      }
    } else if (matKind === "monolith") {
      // Deep brutalist concrete collapse sub-drop (68 -> 18 Hz) + staggered low-pass rubble boom cascade
      const monoOsc = ctx.createOscillator();
      const monoGain = ctx.createGain();
      monoOsc.type = "sine";
      monoOsc.frequency.setValueAtTime(68, t);
      monoOsc.frequency.exponentialRampToValueAtTime(18, t + 0.48);
      monoGain.gain.setValueAtTime(0.001, t);
      monoGain.gain.linearRampToValueAtTime(0.54 * amp, t + 0.018);
      monoGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.62);
      monoOsc.connect(monoGain).connect(this.master);
      monoOsc.start(t);
      monoOsc.stop(t + 0.65);

      playNoiseBurst(0.0, 0.34, 210, 0.85, 0.42, "lowpass");
      playNoiseBurst(0.065, 0.42, 420, 1.15, 0.34, "lowpass");
      playNoiseBurst(0.15, 0.46, 300, 1.0, 0.28, "lowpass");
      tailNode = playNoiseBurst(0.24, 0.52, 560, 1.3, 0.20, "lowpass");
    } else if (matKind === "bone") {
      // Dry woody crack + splinter + hollow rumble
      playNoiseBurst(0, 0.10, 960, 3.2, 0.34);
      playNoiseBurst(0.038, 0.16, 1680, 2.8, 0.24);
      tailNode = playNoiseBurst(0.02, 0.30, 260, 1.4, 0.28);
    } else {
      // Rock / ruin crumble: staggered bandpass noise bursts
      playNoiseBurst(0, 0.22, 340, 1.3, 0.34);
      playNoiseBurst(0.045, 0.28, 720, 1.6, 0.26);
      tailNode = playNoiseBurst(0.11, 0.36, 1080, 1.8, 0.18);
    }

    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      this._activeImpacts = Math.max(0, this._activeImpacts - 1);
    };
    tailNode.onended = release;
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
