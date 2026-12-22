// Procedural Dune Cinematic Soundscape:
// - Desert wind noise, seismic worm rumble, and warm speed-reactive brass fifth drone
// - Rhythmic sand-thumper beat while summoning the Maker
// - Maker breach sub-bass roar and dive groan
// - Material-aware obstacle & monolith collapse impacts
// - Ethereal spice harvest harmonic swell (combo-pitched)
// - 10 distinct zero-alloc procedural Dune ability SFX (5 on-foot + 5 riding)
// - Wardrobe outfit swap & cinematic solar-eclipse menu enter SFX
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
    return this._sweptNoiseBurst(delay, dur, freq, freq, q, gainPeak, filterType, null);
  }

  /** Zero-alloc filtered noise burst reusing pre-allocated white-noise buffer. */
  _sweptNoiseBurst(delay, dur, f0, f1, q, gainPeak, filterType = "bandpass", fMid = null) {
    if (!this.ctx || !this.master || !this._impactBuf) return null;
    const ctx = this.ctx;
    const d = Number.isFinite(delay) && delay >= 0 ? delay : 0;
    const len = Number.isFinite(dur) && dur > 0.02 ? dur : 0.1;
    const freq0 = Number.isFinite(f0) && f0 > 20 ? f0 : 400;
    const freq1 = Number.isFinite(f1) && f1 > 20 ? f1 : freq0;
    const qVal = Number.isFinite(q) && q > 0.05 ? q : 1.0;
    const peak = Number.isFinite(gainPeak) && gainPeak > 0.001 ? Math.min(gainPeak, 0.7) : 0.1;
    const t = ctx.currentTime + d;

    const src = ctx.createBufferSource();
    src.buffer = this._impactBuf;
    src.loop = true;

    const flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(freq0, t);
    if (Number.isFinite(fMid) && fMid > 20) {
      flt.frequency.exponentialRampToValueAtTime(fMid, t + len * 0.45);
      flt.frequency.exponentialRampToValueAtTime(freq1, t + len);
    } else if (Math.abs(freq1 - freq0) > 1) {
      flt.frequency.exponentialRampToValueAtTime(freq1, t + len);
    }
    flt.Q.value = qVal;

    const atk = Math.min(0.018, len * 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0008, t + len);

    src.connect(flt).connect(g).connect(this.master);
    const offset = Math.random() * 0.85;
    src.start(t, offset);
    src.stop(t + len + 0.02);
    return src;
  }

  /** Zero-alloc oscillator helper with safe frequency & gain clamping. */
  _tone(delay, dur, f0, f1, gainPeak, type = "sine", attack = 0.014, fMid = null) {
    if (!this.ctx || !this.master) return null;
    const ctx = this.ctx;
    const d = Number.isFinite(delay) && delay >= 0 ? delay : 0;
    const len = Number.isFinite(dur) && dur > 0.02 ? dur : 0.2;
    const freq0 = Number.isFinite(f0) && f0 > 10 ? f0 : 110;
    const freq1 = Number.isFinite(f1) && f1 > 10 ? f1 : freq0;
    const peak = Number.isFinite(gainPeak) && gainPeak > 0.001 ? Math.min(gainPeak, 0.7) : 0.1;
    const atk = Math.min(Number.isFinite(attack) && attack > 0.002 ? attack : 0.014, len * 0.45);
    const t = ctx.currentTime + d;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq0, t);
    if (Number.isFinite(fMid) && fMid > 10) {
      osc.frequency.exponentialRampToValueAtTime(fMid, t + len * 0.42);
      osc.frequency.exponentialRampToValueAtTime(freq1, t + len);
    } else if (Math.abs(freq1 - freq0) > 0.25) {
      osc.frequency.exponentialRampToValueAtTime(freq1, t + len);
    }

    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0008, t + len);

    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + len + 0.025);
    return osc;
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

  /**
   * 10 distinct zero-alloc procedural Dune ability SFX:
   * - On-Foot (isRiding = false): 1 SAND DASH, 2 THUMPER, 3 SPICE GEYSER, 4 GLASS SPIRES, 5 KHAMSIN
   * - Riding  (isRiding = true):  1 MAKER TURBO, 2 DUNE JUMP, 3 SEISMIC ROAR, 4 PRESCIENCE, 5 CORIOLIS
   * @param {number} slot 1..5
   * @param {boolean} [isRiding]
   */
  ability(slot, isRiding = false) {
    if (this.muted || !this.ctx || !this.master) return;
    const s = Math.floor(Number(slot));
    if (!Number.isFinite(s) || s < 1 || s > 5) return;
    const riding = !!isRiding;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    if (!riding) {
      // ---------------------- ON-FOOT KIT (1..5) ----------------------
      if (s === 1) {
        // 1. SAND DASH: crisp forward wind-slash whoosh + dry sand burst
        this._sweptNoiseBurst(0, 0.26, 380, 2200, 1.8, 0.24, "bandpass");
        this._sweptNoiseBurst(0.025, 0.19, 2500, 1180, 1.2, 0.17, "bandpass");
        this._tone(0, 0.16, 195, 64, 0.14, "sine", 0.008);
      } else if (s === 2) {
        // 2. THUMPER: deep rhythmic metallic sand-thumper beat
        this._tone(0, 0.20, 92, 26, 0.30, "sine", 0.008);
        this._tone(0, 0.22, 420, 392, 0.10, "triangle", 0.006);
        this._tone(0.005, 0.18, 1190, 1110, 0.06, "triangle", 0.005);
        this._sweptNoiseBurst(0, 0.11, 1480, 1260, 7.5, 0.15, "bandpass");
        // Rhythmic mechanical echo thump
        this._tone(0.14, 0.15, 76, 25, 0.16, "sine", 0.007);
        this._sweptNoiseBurst(0.14, 0.08, 640, 420, 2.4, 0.09, "bandpass");
      } else if (s === 3) {
        // 3. SPICE GEYSER: rising volcanic spice updraft roar + warm chime
        this._sweptNoiseBurst(0, 0.54, 175, 1180, 1.1, 0.26, "lowpass");
        this._sweptNoiseBurst(0.06, 0.44, 580, 2450, 1.6, 0.15, "bandpass");
        this._tone(0, 0.48, 48, 38, 0.24, "triangle", 0.03, 98);
        const chime = [523.25, 783.99, 1046.5];
        for (let i = 0; i < chime.length; i++) {
          this._tone(0.10 + i * 0.038, 0.56, chime[i], chime[i] * 1.005, 0.095 - i * 0.016, i === 0 ? "triangle" : "sine", 0.018);
        }
      } else if (s === 4) {
        // 4. GLASS SPIRES: sharp resonant desert-glass crystal chord arpeggio
        this._sweptNoiseBurst(0, 0.14, 3100, 4800, 1.0, 0.15, "highpass");
        const glass = [880, 1108.73, 1318.51, 1760, 2217.46];
        for (let i = 0; i < glass.length; i++) {
          const d = i * 0.026;
          this._tone(d, 0.44, glass[i], glass[i] * 0.996, 0.095 - i * 0.012, i % 2 === 0 ? "sine" : "triangle", 0.006);
        }
      } else if (s === 5) {
        // 5. KHAMSIN: swirling bandpass wind-vortex gust
        this._sweptNoiseBurst(0, 0.68, 360, 480, 3.4, 0.22, "bandpass", 1360);
        this._sweptNoiseBurst(0.09, 0.60, 980, 840, 2.8, 0.18, "bandpass", 300);
        this._tone(0.02, 0.62, 72, 56, 0.12, "sine", 0.06, 112);
      }
      return;
    }

    // ---------------------- RIDING THE MAKER KIT (1..5) ----------------------
    if (s === 1) {
      // 1. MAKER TURBO: seismic sub-bass turbine surge + howling wind roar
      const flt = ctx.createBiquadFilter();
      flt.type = "lowpass";
      flt.frequency.setValueAtTime(125, t);
      flt.frequency.exponentialRampToValueAtTime(540, t + 0.34);
      flt.frequency.exponentialRampToValueAtTime(160, t + 0.62);
      flt.Q.value = 1.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.64);
      const turb = ctx.createOscillator();
      turb.type = "sawtooth";
      turb.frequency.setValueAtTime(42, t);
      turb.frequency.exponentialRampToValueAtTime(92, t + 0.36);
      turb.frequency.exponentialRampToValueAtTime(54, t + 0.62);
      turb.connect(flt).connect(g).connect(this.master);
      turb.start(t);
      turb.stop(t + 0.66);

      this._tone(0, 0.60, 38, 48, 0.28, "sine", 0.04, 68);
      this._sweptNoiseBurst(0, 0.62, 420, 1880, 2.1, 0.24, "bandpass");
      this._sweptNoiseBurst(0.04, 0.56, 260, 940, 0.9, 0.22, "lowpass");
    } else if (s === 2) {
      // 2. DUNE JUMP: heavy rising leviathan breach heave + sand spray rush
      this._tone(0, 0.44, 32, 78, 0.34, "triangle", 0.035);
      this._tone(0.02, 0.54, 56, 38, 0.26, "sine", 0.04, 114);
      this._sweptNoiseBurst(0, 0.50, 210, 1120, 0.85, 0.28, "lowpass");
      this._sweptNoiseBurst(0.07, 0.46, 1650, 740, 1.15, 0.19, "bandpass");
    } else if (s === 3) {
      // 3. SEISMIC ROAR: colossal 52->16 Hz sub-bass horn roar + rubble shockwave
      const hornFlt = ctx.createBiquadFilter();
      hornFlt.type = "lowpass";
      hornFlt.frequency.setValueAtTime(480, t);
      hornFlt.frequency.exponentialRampToValueAtTime(92, t + 0.92);
      hornFlt.Q.value = 2.0;
      const hornGain = ctx.createGain();
      hornGain.gain.setValueAtTime(0.001, t);
      hornGain.gain.linearRampToValueAtTime(0.30, t + 0.045);
      hornGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.96);
      hornFlt.connect(hornGain).connect(this.master);

      for (const detuneHz of [0, 0.65]) {
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(52 + detuneHz, t);
        osc.frequency.exponentialRampToValueAtTime(16 + detuneHz * 0.25, t + 0.92);
        osc.connect(hornFlt);
        osc.start(t);
        osc.stop(t + 0.98);
      }

      this._tone(0, 0.95, 52, 16, 0.38, "sine", 0.03);
      this._sweptNoiseBurst(0, 0.68, 250, 88, 0.9, 0.32, "lowpass");
      this._sweptNoiseBurst(0.12, 0.62, 640, 170, 1.2, 0.22, "lowpass");
    } else if (s === 4) {
      // 4. PRESCIENCE: shimmering mystical harmonic fifth crystal swell
      this._tone(0, 0.98, 110, 110, 0.16, "sine", 0.16);
      this._tone(0.02, 0.96, 164.81, 164.81, 0.12, "sine", 0.18);
      const fifths = [220, 329.63, 440, 659.25, 987.77, 1318.51];
      for (let i = 0; i < fifths.length; i++) {
        const d = i * 0.042;
        this._tone(d, 0.92, fifths[i], fifths[i] * 1.004, 0.088 - i * 0.01, i % 2 === 0 ? "sine" : "triangle", 0.09);
      }
      this._sweptNoiseBurst(0.04, 0.72, 3400, 5200, 1.4, 0.055, "highpass");
    } else if (s === 5) {
      // 5. CORIOLIS: roaring wide-band desert tempest storm surge
      this._sweptNoiseBurst(0, 0.94, 240, 310, 0.75, 0.30, "lowpass", 920);
      this._sweptNoiseBurst(0.06, 0.88, 720, 620, 2.4, 0.22, "bandpass", 2150);
      this._sweptNoiseBurst(0.10, 0.76, 2300, 3900, 0.9, 0.14, "highpass");
      this._tone(0, 0.92, 42, 24, 0.28, "triangle", 0.08, 66);
    }
  }

  /** Crisp cloth-rustle + warm bronze chime on wardrobe outfit selection. */
  outfitSwap() {
    if (this.muted || !this.ctx || !this.master) return;
    // Crisp fabric rustle
    this._sweptNoiseBurst(0, 0.11, 1420, 920, 1.6, 0.12, "bandpass");
    this._sweptNoiseBurst(0.042, 0.09, 2280, 1480, 2.0, 0.085, "bandpass");
    // Warm bronze harmonic chime (G4 - D5 - D6)
    this._tone(0.015, 0.46, 392.0, 390.5, 0.10, "triangle", 0.010);
    this._tone(0.032, 0.50, 587.33, 586.0, 0.085, "sine", 0.012);
    this._tone(0.045, 0.36, 1174.66, 1170.0, 0.038, "sine", 0.008);
  }

  /** Cinematic low solar-eclipse bass swell + airy gold shimmer on launching into the desert. */
  menuEnter() {
    if (this.muted || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Low solar-eclipse brass-sub swell (A1 + E2 fifth)
    this._tone(0, 1.25, 55.0, 49.0, 0.28, "sine", 0.18);
    const flt = ctx.createBiquadFilter();
    flt.type = "lowpass";
    flt.frequency.setValueAtTime(110, t);
    flt.frequency.exponentialRampToValueAtTime(440, t + 0.38);
    flt.frequency.exponentialRampToValueAtTime(135, t + 1.22);
    flt.Q.value = 1.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.22);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 1.26);
    flt.connect(g).connect(this.master);

    for (const freq of [55.0, 82.41]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, t);
      osc.connect(flt);
      osc.start(t);
      osc.stop(t + 1.30);
    }

    // Airy gold shimmer veil (A4, E5, A5, E6)
    const gold = [440.0, 659.25, 880.0, 1318.51];
    for (let i = 0; i < gold.length; i++) {
      const d = 0.05 + i * 0.055;
      this._tone(d, 1.05, gold[i], gold[i] * 1.003, 0.08 - i * 0.012, i === 0 ? "triangle" : "sine", 0.12);
    }
    this._sweptNoiseBurst(0.04, 0.80, 2400, 4400, 1.2, 0.055, "highpass");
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
