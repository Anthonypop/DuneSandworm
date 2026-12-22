// Procedural Dune Cinematic Soundscape:
// - Desert wind noise, seismic worm rumble, and warm speed-reactive brass fifth drone
// - Rhythmic sand-thumper beat while summoning the Maker
// - Maker breach sub-bass roar and dive groan
// - Material-aware obstacle & monolith collapse impacts
// - Ethereal spice harvest harmonic swell (combo-pitched)
// - 5 distinct desert ability SFX
// Starts on first user gesture; pre-allocates reusable noise buffer once.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._acc = 0;
    this._thumperAcc = 0;
    this._wasBreached = false;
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
      this.master.gain.value = this.muted ? 0 : 0.52;
      this.master.connect(ctx.destination);

      // Pre-allocate 1 s white-noise buffer once for zero-alloc impact & ability synthesis
      const impactLen = ctx.sampleRate;
      const impactBuf = ctx.createBuffer(1, impactLen, ctx.sampleRate);
      const impactData = impactBuf.getChannelData(0);
      for (let i = 0; i < impactLen; i++) {
        impactData[i] = Math.random() * 2 - 1;
      }
      this._impactBuf = impactBuf;

      // 1. Desert wind: filtered looping pink-brown noise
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

      // 2. Seismic worm rumble sub-oscillator
      this.rumble = ctx.createOscillator();
      this.rumble.type = "sine";
      this.rumble.frequency.value = 36;
      this.rumbleGain = ctx.createGain();
      this.rumbleGain.gain.value = 0.04;
      this.rumble.connect(this.rumbleGain).connect(this.master);
      this.rumble.start();

      // 3. Cinematic Dune brass fifth drone (swells warmly while riding the Maker)
      this.droneFilter = ctx.createBiquadFilter();
      this.droneFilter.type = "lowpass";
      this.droneFilter.frequency.value = 180;
      this.droneFilter.Q.value = 1.4;
      this.droneGain = ctx.createGain();
      this.droneGain.gain.value = 0.0;
      this.droneFilter.connect(this.droneGain).connect(this.master);

      this.droneA = ctx.createOscillator();
      this.droneA.type = "sawtooth";
      this.droneA.frequency.value = 55.0; // A1
      this.droneA.connect(this.droneFilter);
      this.droneA.start();

      this.droneB = ctx.createOscillator();
      this.droneB.type = "sawtooth";
      this.droneB.frequency.value = 82.41; // E2 perfect fifth
      this.droneB.detune.value = 4.5;
      this.droneB.connect(this.droneFilter);
      this.droneB.start();
    } catch (err) {
      this.ctx = null;
      console.warn("[audio]", err);
    }
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.52, this.ctx.currentTime, 0.03);
    }
  }

  _noiseBurst(delay, dur, freq, q, gainPeak, filterType = "bandpass") {
    if (!this.ctx || !this.master || !this._impactBuf) return null;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this._impactBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(freq, t + delay);
    flt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, t + delay);
    g.gain.linearRampToValueAtTime(gainPeak, t + delay + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t + delay + dur);
    src.connect(flt).connect(g).connect(this.master);
    const offset = Math.random() * Math.max(0.05, 0.95 - dur);
    src.start(t + delay, offset, dur + 0.02);
    return src;
  }

  /** Rhythmic desert thumper beat while summoning the sandworm. */
  thumper() {
    if (this.muted || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(84, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.16);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.26, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.22);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.24);
    this._noiseBurst(0, 0.07, 680, 2.2, 0.10, "bandpass");
  }

  /** Seismic roar when the Maker erupts out of the dunes. */
  breach() {
    if (this.muted || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(62, t);
    osc.frequency.exponentialRampToValueAtTime(21, t + 0.62);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.38, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.72);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.75);

    this._noiseBurst(0, 0.55, 290, 0.9, 0.32, "lowpass");
    this._noiseBurst(0.08, 0.45, 780, 1.4, 0.18, "bandpass");
  }

  /** Deep sub-bass groan as the Maker dives back beneath the sand. */
  dive() {
    if (this.muted || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(48, t);
    osc.frequency.exponentialRampToValueAtTime(19, t + 0.48);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.54);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.56);
    this._noiseBurst(0, 0.36, 220, 0.8, 0.16, "lowpass");
  }

  /** Ethereal spice-harvest harmonic swell, subtly pitched up by combo chain. */
  spiceCollect(combo = 1) {
    if (this.muted || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const c = Math.max(1, Math.min(8, Number.isFinite(combo) ? combo : 1));
    const pitchMul = Math.pow(1.059463, Math.min(c - 1, 5)); // semitone climb per combo

    // Warm golden sub bloom
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(110 * pitchMul, t);
    sg.gain.setValueAtTime(0.001, t);
    sg.gain.linearRampToValueAtTime(0.22, t + 0.04);
    sg.gain.exponentialRampToValueAtTime(0.0008, t + 0.72);
    sub.connect(sg).connect(this.master);
    sub.start(t);
    sub.stop(t + 0.75);

    // Rising desert harmonic triad (A4, E5, B5, C#6)
    const notes = [440, 659.25, 987.77, 1108.73];
    for (let i = 0; i < notes.length; i++) {
      const delay = i * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(notes[i] * pitchMul, t + delay);
      g.gain.setValueAtTime(0.0008, t + delay);
      g.gain.linearRampToValueAtTime(0.11 - i * 0.016, t + delay + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0008, t + delay + 0.78);
      osc.connect(g).connect(this.master);
      osc.start(t + delay);
      osc.stop(t + delay + 0.82);
    }
  }

  /** Distinct procedural SFX for abilities 1..5. */
  ability(slot) {
    if (this.muted || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (slot === 1) {
      // Crescent Surge: sweeping low-mid sand whoosh
      this._noiseBurst(0, 0.34, 520, 1.4, 0.22, "bandpass");
      this._noiseBurst(0.04, 0.28, 1100, 1.8, 0.12, "bandpass");
    } else if (slot === 2) {
      // Spice Lash: taut whip crack
      this._noiseBurst(0, 0.14, 1850, 2.5, 0.18, "bandpass");
    } else if (slot === 3) {
      // Spice Blow: deep resonant blast + shimmer
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(110, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.36);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.30, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.45);
      this._noiseBurst(0.02, 0.36, 440, 1.1, 0.24, "lowpass");
    } else if (slot === 4) {
      // Spice Shards: crisp glass-crystal arpeggio
      const freqs = [1046.5, 1318.5, 1568.0];
      for (let i = 0; i < freqs.length; i++) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freqs[i], t + i * 0.03);
        g.gain.setValueAtTime(0.001, t + i * 0.03);
        g.gain.linearRampToValueAtTime(0.09, t + i * 0.03 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0008, t + i * 0.03 + 0.32);
        osc.connect(g).connect(this.master);
        osc.start(t + i * 0.03);
        osc.stop(t + i * 0.03 + 0.35);
      }
    } else if (slot === 5) {
      // Dust Devil: swirling wind vortex gust
      this._noiseBurst(0, 0.58, 620, 3.2, 0.20, "bandpass");
      this._noiseBurst(0.10, 0.48, 340, 1.6, 0.18, "bandpass");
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

    const playNoiseBurst = (delay, dur, freq, q, gainPeak, filterType = "bandpass") =>
      this._noiseBurst(delay, dur, freq, q, gainPeak * amp, filterType);

    let tailNode = subOsc;

    if (matKind === "metal") {
      playNoiseBurst(0, 0.28, 1380, 9.5, 0.28);
      tailNode = playNoiseBurst(0.025, 0.38, 2240, 11.0, 0.20) || subOsc;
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
      tailNode = playNoiseBurst(0.24, 0.52, 560, 1.3, 0.20, "lowpass") || monoOsc;
    } else if (matKind === "bone") {
      playNoiseBurst(0, 0.10, 960, 3.2, 0.34);
      playNoiseBurst(0.038, 0.16, 1680, 2.8, 0.24);
      tailNode = playNoiseBurst(0.02, 0.30, 260, 1.4, 0.28) || subOsc;
    } else {
      playNoiseBurst(0, 0.22, 340, 1.3, 0.34);
      playNoiseBurst(0.045, 0.28, 720, 1.6, 0.26);
      tailNode = playNoiseBurst(0.11, 0.36, 1080, 1.8, 0.18) || subOsc;
    }

    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      this._activeImpacts = Math.max(0, this._activeImpacts - 1);
    };
    tailNode.onended = release;
  }

  update(speed01, dt, emerge = 0) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 1 / 60;
    const em = Number.isFinite(emerge) ? Math.min(Math.max(emerge, 0), 1) : 0;

    // Detect breach & dive transitions
    const breachedNow = em > 0.62;
    if (breachedNow && !this._wasBreached) this.breach();
    else if (!breachedNow && this._wasBreached && em < 0.38) this.dive();
    this._wasBreached = breachedNow;

    // Rhythmic thumper pulse while summoning the Maker
    if (em > 0.04 && em < 0.62) {
      this._thumperAcc += safeDt;
      if (this._thumperAcc >= 0.40) {
        this._thumperAcc -= 0.40;
        this.thumper();
      }
    } else {
      this._thumperAcc = 0.28;
    }

    if (!this.ctx || !this.windGain || !this.rumbleGain) return;
    this._acc += safeDt;
    if (this._acc < 0.1) return;
    this._acc -= 0.1;
    const s = Number.isFinite(speed01) ? Math.min(Math.max(speed01, 0), 1) : 0;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.08 + s * 0.30, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(360 + s * 720, t, 0.2);
    this.rumbleGain.gain.setTargetAtTime(0.03 + s * 0.12 + em * 0.06, t, 0.2);
    this.rumble.frequency.setTargetAtTime(32 + s * 26, t, 0.2);
    if (this.droneGain && this.droneFilter) {
      const rideWeight = em * (0.25 + 0.75 * s);
      this.droneGain.gain.setTargetAtTime(rideWeight * 0.085, t, 0.35);
      this.droneFilter.frequency.setTargetAtTime(160 + rideWeight * 360, t, 0.35);
    }
  }
}
