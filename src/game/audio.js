/**
 * Procedural audio for the sandworm ride. Every sound is synthesised with
 * WebAudio at runtime. The game ships zero audio files.
 *
 * Layers:
 *   wind    looped filtered noise, brighter and louder as speed rises
 *   rumble  looped brown noise plus a low sine, the worm body under you
 *   breach  rising whoosh with a low thump as the worm leaves the sand
 *   land    soft thump and sand burst on touchdown
 *   chime   short spice pickup notes, cycling up a pentatonic scale
 *   ability quick bright whoosh for sand abilities
 *
 * Usage:
 *   const audio = new GameAudio();
 *   // on the first click or key press:
 *   audio.start();
 *   // every frame:
 *   audio.update(dt, controller.speed01, airborne);
 *   // events:
 *   audio.breach(); audio.land(); audio.chime(); audio.ability();
 *   // M key:
 *   const muted = audio.toggleMute();
 *
 * Every method is safe before start() and safe when the browser has no
 * AudioContext. Calls simply do nothing in those cases.
 */

const MASTER_LEVEL = 0.32;

// Spice chime scale, D major pentatonic across one octave.
const CHIME_NOTES = [1174.66, 1318.51, 1479.98, 1760.0, 1975.53, 2349.32];

function clamp01(v) {
    if (!Number.isFinite(v)) return 0;
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class GameAudio {
    constructor() {
        this.muted = false;

        this._ctx = null;
        this._master = null;
        this._noiseBuffer = null;

        // Continuous bed nodes, built once in start().
        this._windFilter = null;
        this._windGain = null;
        this._rumbleGain = null;
        this._subOsc = null;
        this._subGain = null;

        // Smoothed state so parameter moves stay click free.
        this._speed = 0;
        this._air = 0;
        this._chimeStep = 0;
    }

    /**
     * Create the AudioContext and the continuous wind and rumble beds.
     * Call from the first user gesture so the browser allows playback.
     * Safe to call repeatedly. Later calls only resume a suspended context.
     * Returns true when audio is live.
     */
    start() {
        try {
            if (this._ctx) {
                if (this._ctx.state === "suspended") this._ctx.resume();
                return true;
            }

            const Ctor = typeof window !== "undefined"
                ? window.AudioContext || window.webkitAudioContext
                : undefined;
            if (!Ctor) return false;

            const ctx = new Ctor();
            this._ctx = ctx;

            // Master chain: gain into a gentle compressor into the speakers.
            // The compressor keeps breach and landing peaks tasteful.
            const master = ctx.createGain();
            master.gain.value = this.muted ? 0 : MASTER_LEVEL;
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -18;
            comp.knee.value = 18;
            comp.ratio.value = 6;
            comp.attack.value = 0.004;
            comp.release.value = 0.24;
            master.connect(comp);
            comp.connect(ctx.destination);
            this._master = master;

            this._noiseBuffer = this._makeNoiseBuffer(ctx, 2.5);

            this._buildWind(ctx);
            this._buildRumble(ctx);

            if (ctx.state === "suspended") ctx.resume();
            return true;
        } catch (err) {
            // Audio is decoration. The game runs on without it.
            this._ctx = null;
            this._master = null;
            return false;
        }
    }

    /**
     * Per frame update for the wind and rumble beds.
     * dt in seconds, speed01 in 0..1, airborne true during a breach arc.
     */
    update(dt, speed01, airborne) {
        if (!this._ctx || !this._master) return;
        try {
            const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
            const targetSpeed = clamp01(speed01);
            const targetAir = airborne ? 1 : 0;

            // Exponential smoothing, frame rate independent.
            const kSpeed = 1 - Math.exp(-step * 3.2);
            const kAir = 1 - Math.exp(-step * 4.5);
            this._speed += (targetSpeed - this._speed) * kSpeed;
            this._air += (targetAir - this._air) * kAir;

            const s = this._speed;
            const air = this._air;
            const t = this._ctx.currentTime;
            const tau = 0.09;

            // Wind: quiet desert air at rest, a bright rush at full speed.
            // Airborne time opens the filter further and lifts the level.
            const windLevel = 0.012 + Math.pow(s, 1.6) * 0.15 + air * s * 0.05;
            const windFreq = 300 + s * 1450 + air * 350;
            this._windGain.gain.setTargetAtTime(windLevel, t, tau);
            this._windFilter.frequency.setTargetAtTime(windFreq, t, tau);

            // Rumble: strongest while the worm ploughs through sand at speed.
            // It falls away during a breach arc and returns on landing.
            const ground = 1 - air * 0.88;
            const rumbleLevel = (0.016 + s * 0.105) * ground;
            const subLevel = (0.01 + s * 0.05) * ground;
            this._rumbleGain.gain.setTargetAtTime(rumbleLevel, t, tau);
            this._subGain.gain.setTargetAtTime(subLevel, t, tau);
            this._subOsc.frequency.setTargetAtTime(34 + s * 15, t, tau);
        } catch (err) {
            // Keep the frame loop alive whatever the audio graph does.
        }
    }

    /** Rising whoosh plus low thump as the worm bursts out of the dune. */
    breach() {
        if (!this._ready()) return;
        try {
            const ctx = this._ctx;
            const t = ctx.currentTime;

            // Main whoosh: bandpass sweeping up, then settling back down.
            const { src, offset } = this._noiseSource();
            const filter = ctx.createBiquadFilter();
            filter.type = "bandpass";
            filter.Q.value = 0.9;
            filter.frequency.setValueAtTime(220, t);
            filter.frequency.exponentialRampToValueAtTime(1650, t + 0.38);
            filter.frequency.exponentialRampToValueAtTime(480, t + 0.95);
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.exponentialRampToValueAtTime(0.26, t + 0.16);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
            src.connect(filter);
            filter.connect(gain);
            gain.connect(this._master);
            src.start(t, offset);
            src.stop(t + 1.05);
            src.onended = () => { src.disconnect(); filter.disconnect(); gain.disconnect(); };

            // Sand burst on top: short bright hiss.
            this._noiseBurst(t, 0.5, "highpass", 1800, 0.05, 0.02);

            // Low body thump under the whoosh.
            this._thump(t, 72, 34, 0.2, 0.75);
        } catch (err) { /* decoration only */ }
    }

    /** Soft thump and sand burst when the worm lands back in the dune. */
    land() {
        if (!this._ready()) return;
        try {
            const t = this._ctx.currentTime;
            this._thump(t, 60, 29, 0.3, 0.5);
            this._noiseBurst(t, 0.38, "lowpass", 420, 0.2, 0.015);
            this._noiseBurst(t + 0.03, 0.3, "bandpass", 900, 0.045, 0.03);
        } catch (err) { /* decoration only */ }
    }

    /** Spice pickup chime. Repeat pickups climb the scale, then wrap. */
    chime() {
        if (!this._ready()) return;
        try {
            const ctx = this._ctx;
            const t = ctx.currentTime;
            const freq = CHIME_NOTES[this._chimeStep % CHIME_NOTES.length];
            this._chimeStep += 1;

            this._tone(t, freq, "sine", 0.075, 0.85);
            this._tone(t + 0.015, freq * 2, "sine", 0.028, 0.55);
            this._tone(t + 0.09, freq * 1.5, "triangle", 0.032, 0.7);
        } catch (err) { /* decoration only */ }
    }

    /** Quick bright whoosh for casting a sand ability. */
    ability() {
        if (!this._ready()) return;
        try {
            const ctx = this._ctx;
            const t = ctx.currentTime;

            const { src, offset } = this._noiseSource();
            const filter = ctx.createBiquadFilter();
            filter.type = "bandpass";
            filter.Q.value = 1.4;
            filter.frequency.setValueAtTime(550, t);
            filter.frequency.exponentialRampToValueAtTime(2500, t + 0.22);
            filter.frequency.exponentialRampToValueAtTime(800, t + 0.5);
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.exponentialRampToValueAtTime(0.15, t + 0.09);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
            src.connect(filter);
            filter.connect(gain);
            gain.connect(this._master);
            src.start(t, offset);
            src.stop(t + 0.56);
            src.onended = () => { src.disconnect(); filter.disconnect(); gain.disconnect(); };

            // Faint spice shimmer riding the whoosh.
            const osc = ctx.createOscillator();
            osc.type = "sine";
            osc.frequency.setValueAtTime(880, t);
            osc.frequency.exponentialRampToValueAtTime(1318.51, t + 0.3);
            const oscGain = ctx.createGain();
            oscGain.gain.setValueAtTime(0.0001, t);
            oscGain.gain.exponentialRampToValueAtTime(0.026, t + 0.08);
            oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
            osc.connect(oscGain);
            oscGain.connect(this._master);
            osc.start(t);
            osc.stop(t + 0.5);
            osc.onended = () => { osc.disconnect(); oscGain.disconnect(); };
        } catch (err) { /* decoration only */ }
    }

    /** Flip mute. Works before start(). Returns the new muted state. */
    toggleMute() {
        this.muted = !this.muted;
        this._applyMute();
        return this.muted;
    }

    /** Set mute directly. Works before start(). Returns the muted state. */
    setMuted(muted) {
        this.muted = !!muted;
        this._applyMute();
        return this.muted;
    }

    // ------------------------------------------------------------ internals

    _ready() {
        return !!(this._ctx && this._master && this._noiseBuffer);
    }

    _applyMute() {
        if (!this._ctx || !this._master) return;
        try {
            const t = this._ctx.currentTime;
            const level = this.muted ? 0 : MASTER_LEVEL;
            this._master.gain.cancelScheduledValues(t);
            this._master.gain.setTargetAtTime(level, t, 0.03);
        } catch (err) { /* decoration only */ }
    }

    _makeNoiseBuffer(ctx, seconds) {
        const length = Math.floor(ctx.sampleRate * seconds);
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        // Crossfade the tail into the head so the loop point stays silent.
        const fade = Math.min(4096, length >> 2);
        for (let i = 0; i < fade; i++) {
            const w = i / fade;
            data[i] = data[i] * w + data[length - fade + i] * (1 - w);
        }
        return buffer;
    }

    _noiseSource() {
        const src = this._ctx.createBufferSource();
        src.buffer = this._noiseBuffer;
        src.loop = true;
        // Random offset so repeated whooshes vary a little.
        return { src, offset: Math.random() * 2 };
    }

    _buildWind(ctx) {
        const src = ctx.createBufferSource();
        src.buffer = this._noiseBuffer;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 320;
        filter.Q.value = 0.55;

        const gain = ctx.createGain();
        gain.gain.value = 0.012;

        src.connect(filter);
        filter.connect(gain);
        gain.connect(this._master);
        src.start();

        // Slow gusting: an LFO wandering the filter centre.
        const lfo = ctx.createOscillator();
        lfo.type = "sine";
        lfo.frequency.value = 0.07;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 90;
        lfo.connect(lfoDepth);
        lfoDepth.connect(filter.frequency);
        lfo.start();

        this._windFilter = filter;
        this._windGain = gain;
    }

    _buildRumble(ctx) {
        // Brown noise: integrated white noise, deep and soft.
        const length = Math.floor(ctx.sampleRate * 3);
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let last = 0;
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            last = (last + 0.02 * white) / 1.02;
            data[i] = Math.max(-1, Math.min(1, last * 3.2));
        }
        const fade = Math.min(8192, length >> 2);
        for (let i = 0; i < fade; i++) {
            const w = i / fade;
            data[i] = data[i] * w + data[length - fade + i] * (1 - w);
        }

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 95;
        filter.Q.value = 0.4;

        const gain = ctx.createGain();
        gain.gain.value = 0.016;

        src.connect(filter);
        filter.connect(gain);
        gain.connect(this._master);
        src.start();

        // Sub sine for the physical weight of the worm.
        const sub = ctx.createOscillator();
        sub.type = "sine";
        sub.frequency.value = 36;
        const subGain = ctx.createGain();
        subGain.gain.value = 0.01;
        sub.connect(subGain);
        subGain.connect(this._master);
        sub.start();

        this._rumbleGain = gain;
        this._subOsc = sub;
        this._subGain = subGain;
    }

    /** Short filtered noise burst with a fast attack and smooth decay. */
    _noiseBurst(t, duration, type, freq, peak, attack) {
        const ctx = this._ctx;
        const { src, offset } = this._noiseSource();
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = freq;
        filter.Q.value = 0.7;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this._master);
        src.start(t, offset);
        src.stop(t + duration + 0.05);
        src.onended = () => { src.disconnect(); filter.disconnect(); gain.disconnect(); };
    }

    /** Low sine pitch drop, the body of a breach or landing. */
    _thump(t, fromHz, toHz, peak, duration) {
        const ctx = this._ctx;
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(fromHz, t);
        osc.frequency.exponentialRampToValueAtTime(toHz, t + duration * 0.8);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(peak, t + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
        osc.connect(gain);
        gain.connect(this._master);
        osc.start(t);
        osc.stop(t + duration + 0.05);
        osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    }

    /** Single decaying tone for chime partials. */
    _tone(t, freq, type, peak, duration) {
        const ctx = this._ctx;
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = freq;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(peak, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
        osc.connect(gain);
        gain.connect(this._master);
        osc.start(t);
        osc.stop(t + duration + 0.05);
        osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    }
}
