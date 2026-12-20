/**
 * Procedural audio for the sandworm ride. Every sound is synthesised with
 * WebAudio at runtime. The game ships zero audio files.
 *
 * Layers:
 *   wind    looped filtered noise plus a high hiss layer, brighter and
 *           louder as speed rises, swelling through a breach arc
 *   rumble  looped brown noise plus a low sine, the worm body under you,
 *           strong on the sand, thin in the air, swelling back on landing
 *   breach  rising whoosh with a low thump as the worm leaves the sand
 *   land    weighted thud and sand burst on touchdown, scaled by impact
 *   chime   spice pickup notes, climbing a pentatonic scale on quick
 *           pickups and settling back to the root after a quiet gap
 *   ability quick bright whoosh for sand abilities
 *
 * Usage:
 *   const audio = new GameAudio();
 *   // on the first click or key press:
 *   audio.start();
 *   // every frame (breach01 is optional, 0..1 through the arc):
 *   audio.update(dt, controller.speed01, airborne, controller.breach01);
 *   // events (land intensity is optional, 0..1):
 *   audio.breach(); audio.land(); audio.chime(); audio.ability();
 *   // M key:
 *   const muted = audio.toggleMute();
 *
 * Every method is safe before start() and safe when the browser has no
 * AudioContext. Calls simply do nothing in those cases, apart from mute
 * state and smoothed speed tracking, which stay live either way.
 */

const MASTER_LEVEL = 0.32;

// Spice chime scale, D major pentatonic across one octave.
const CHIME_NOTES = [1174.66, 1318.51, 1479.98, 1760.0, 1975.53, 2349.32];
// A quiet gap longer than this sends the chime back to the root note.
const CHIME_RESET_GAP = 2.5;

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
        this._windHissFilter = null;
        this._windHissGain = null;
        this._windLfoDepth = null;
        this._rumbleFilter = null;
        this._rumbleGain = null;
        this._subOsc = null;
        this._subGain = null;

        // Smoothed state so parameter moves stay click free. Tracked even
        // before start(), so the beds open at the right level on frame one.
        this._speed = 0;
        this._air = 0;
        this._accel = 0;
        this._airTime = 0;
        this._landSwell = 0;
        this._chimeStep = 0;
        this._lastChimeAt = -Infinity;
    }

    /**
     * Create the AudioContext and the continuous wind and rumble beds.
     * Call from the first user gesture so the browser allows playback.
     * Safe to call repeatedly. Later calls only resume a paused context.
     * Returns true when audio is live.
     */
    start() {
        try {
            if (this._ctx) {
                this._resume();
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

            this._resume();
            return true;
        } catch (err) {
            // Audio is decoration. The game runs on without it. Close a
            // half built context so a later start() gets a clean retry.
            if (this._ctx && typeof this._ctx.close === "function") {
                try { this._ctx.close(); } catch (closeErr) { /* already gone */ }
            }
            this._ctx = null;
            this._master = null;
            this._noiseBuffer = null;
            return false;
        }
    }

    /**
     * Per frame update for the wind and rumble beds.
     * dt in seconds, speed01 in 0..1, airborne true during a breach arc.
     * breach01 is optional: 0 at launch, 1 at touchdown. When the caller
     * passes it, wind swell follows the true arc height. When omitted,
     * smoothed air time stands in for arc height.
     */
    update(dt, speed01, airborne, breach01) {
        const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
        const targetSpeed = clamp01(speed01);
        const targetAir = airborne ? 1 : 0;

        // Exponential smoothing, frame rate independent.
        const kSpeed = 1 - Math.exp(-step * 3.2);
        const kAir = 1 - Math.exp(-step * 4.5);
        const prevSpeed = this._speed;
        this._speed += (targetSpeed - this._speed) * kSpeed;
        this._air += (targetAir - this._air) * kAir;

        // Acceleration feeds a gust term, so boosting feels like wind
        // picking up and braking lets the rush fall away.
        const rawAccel = step > 0 ? (this._speed - prevSpeed) / step : 0;
        this._accel += (rawAccel - this._accel) * (1 - Math.exp(-step * 2.5));

        if (airborne) {
            this._airTime += step;
        } else {
            this._airTime = 0;
        }
        // Landing swell decays over roughly half a second.
        this._landSwell *= Math.exp(-step * 2.2);
        if (this._landSwell < 0.001) this._landSwell = 0;

        if (!this._ctx || !this._master) return;
        try {
            const s = this._speed;
            const air = this._air;
            const gust = Math.min(Math.max(this._accel, 0), 1.2) * 0.045;
            // Arc height: peak of the breach swells the wind most.
            const arc = Number.isFinite(breach01) && airborne
                ? Math.sin(Math.PI * clamp01(breach01))
                : air;
            const t = this._ctx.currentTime;
            const tau = 0.09;

            // Wind: quiet desert air at rest, a bright rush at full speed.
            // Arc height opens the filter and lifts the level further.
            const windLevel = 0.012 + Math.pow(s, 1.6) * 0.15
                + arc * s * 0.06 + gust;
            const windFreq = 300 + s * 1450 + arc * 420 + gust * 2600;
            this._windGain.gain.setTargetAtTime(windLevel, t, tau);
            this._windFilter.frequency.setTargetAtTime(windFreq, t, tau);
            // A tighter band at speed gives the rush a faint whistle edge.
            this._windFilter.Q.setTargetAtTime(0.55 + s * 0.85, t, tau);
            // Gust wandering deepens with speed, calm air stays steady.
            this._windLfoDepth.gain.setTargetAtTime(45 + s * 260, t, tau);

            // Hiss layer: sand grains streaming past, only near top speed
            // and through the top of a breach arc.
            const hissLevel = Math.pow(s, 2.6) * 0.035 + arc * s * s * 0.02;
            this._windHissGain.gain.setTargetAtTime(hissLevel, t, tau);
            this._windHissFilter.frequency.setTargetAtTime(
                2400 + s * 2200 + arc * 600, t, tau);

            // Rumble: strongest while the worm ploughs through sand at
            // speed. It falls away during a breach arc, then swells back
            // through the landing. Filter opens with speed so fast ground
            // contact sounds rougher than a slow glide.
            const ground = 1 - air * 0.88;
            const swell = 1 + this._landSwell * 0.9;
            const rumbleLevel = (0.016 + s * 0.105) * ground * swell;
            const subLevel = (0.01 + s * 0.05) * ground * swell;
            this._rumbleGain.gain.setTargetAtTime(rumbleLevel, t, tau);
            this._rumbleFilter.frequency.setTargetAtTime(
                70 + s * 95 + this._landSwell * 40, t, tau);
            this._subGain.gain.setTargetAtTime(subLevel, t, tau);
            // Sub pitch climbs with speed and dips at the arc peak, where
            // the worm body leaves the sand behind.
            this._subOsc.frequency.setTargetAtTime(
                34 + s * 15 - arc * 5, t, tau);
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
            // A fast launch throws more sand than a slow hop.
            const power = 0.7 + this._speed * 0.55;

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
            gain.gain.exponentialRampToValueAtTime(0.26 * power, t + 0.16);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
            src.connect(filter);
            filter.connect(gain);
            gain.connect(this._master);
            src.start(t, offset);
            src.stop(t + 1.05);
            src.onended = () => { src.disconnect(); filter.disconnect(); gain.disconnect(); };

            // Sand burst on top: short bright hiss.
            this._noiseBurst(t, 0.5, "highpass", 1800, 0.05 * power, 0.02);

            // Low body thump under the whoosh.
            this._thump(t, 72, 34, 0.2 * power, 0.75);
        } catch (err) { /* decoration only */ }
    }

    /**
     * Weighted thud and sand burst when the worm lands back in the dune.
     * intensity is optional, 0..1. Omitted, impact is derived from the
     * tracked speed and air time, so a long fast arc lands heavier than
     * a short hop with zero caller changes.
     */
    land(intensity) {
        // Swell the rumble bed even when the thud itself cannot play.
        const derived = 0.35 + this._speed * 0.4
            + Math.min(this._airTime, 1.4) * 0.22;
        const impact = Number.isFinite(intensity)
            ? clamp01(intensity)
            : clamp01(derived);
        this._landSwell = Math.max(this._landSwell, impact);
        // Touchdown is instant: drop the smoothed air state so rumble
        // weight returns with the thud instead of fading in behind it.
        this._air *= 0.2;
        if (!this._ready()) return;
        try {
            const t = this._ctx.currentTime;
            const weight = 0.55 + impact * 0.75;

            // Main thud: deeper and longer as impact grows.
            this._thump(t, 64 - impact * 10, 27, 0.3 * weight, 0.45 + impact * 0.3);
            // Sand body burst, plus a brighter spray crest just after.
            this._noiseBurst(t, 0.38 + impact * 0.25, "lowpass", 420,
                0.2 * weight, 0.015);
            this._noiseBurst(t + 0.03, 0.3, "bandpass", 900,
                0.045 * weight, 0.03);
            // Settling second thump as the worm body takes the weight.
            this._thump(t + 0.1, 48, 30, 0.1 * weight, 0.4);
        } catch (err) { /* decoration only */ }
    }

    /**
     * Spice pickup chime. Quick repeat pickups climb the scale and gain a
     * sparkle partial. A quiet gap resets the climb to the root note.
     */
    chime() {
        if (!this._ready()) return;
        try {
            const ctx = this._ctx;
            const t = ctx.currentTime;
            const gap = t - this._lastChimeAt;
            if (gap > CHIME_RESET_GAP) this._chimeStep = 0;
            this._lastChimeAt = t;

            const stepIndex = this._chimeStep;
            const freq = CHIME_NOTES[stepIndex % CHIME_NOTES.length];
            this._chimeStep += 1;

            // Very rapid pickups play a touch softer so stacks stay sweet.
            const level = gap < 0.09 ? 0.7 : 1;

            // Warm root under the note, main partial, soft fifth above.
            this._tone(t, freq * 0.5, "sine", 0.03 * level, 0.7);
            this._tone(t, freq, "sine", 0.075 * level, 0.85);
            this._tone(t + 0.015, freq * 2, "sine", 0.028 * level, 0.55);
            this._tone(t + 0.09, freq * 1.5, "triangle", 0.032 * level, 0.7);
            // High in a climb, a faint sparkle crowns the note.
            if (stepIndex >= 3) {
                this._tone(t + 0.05, freq * 3, "sine", 0.014 * level, 0.4);
            }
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

    /**
     * Resume a paused context. Covers "suspended" from autoplay policy
     * and "interrupted" from mobile browsers. Resume returns a promise
     * in modern browsers; swallow rejections so a blocked resume stays
     * silent in the console and the next gesture retries.
     */
    _resume() {
        if (!this._ctx) return;
        try {
            if (this._ctx.state === "suspended"
                || this._ctx.state === "interrupted") {
                const pending = this._ctx.resume();
                if (pending && typeof pending.catch === "function") {
                    pending.catch(() => { /* next gesture retries */ });
                }
            }
        } catch (err) { /* decoration only */ }
    }

    _applyMute() {
        if (!this._ctx || !this._master) return;
        try {
            const t = this._ctx.currentTime;
            const level = this.muted ? 0 : MASTER_LEVEL;
            const gain = this._master.gain;
            // Anchor at the live value, then ramp. Repeated fast toggles
            // always land on the latest target with zero zipper clicks.
            gain.cancelScheduledValues(t);
            gain.setValueAtTime(gain.value, t);
            gain.linearRampToValueAtTime(level, t + 0.04);
            // Unmuting doubles as a wake up for a paused context.
            if (!this.muted) this._resume();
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

        // Slow stereo wander where the browser supports panning. The
        // guard keeps older engines on a plain mono path.
        if (typeof ctx.createStereoPanner === "function") {
            const pan = ctx.createStereoPanner();
            gain.connect(pan);
            pan.connect(this._master);
            const panLfo = ctx.createOscillator();
            panLfo.type = "sine";
            panLfo.frequency.value = 0.045;
            const panDepth = ctx.createGain();
            panDepth.gain.value = 0.22;
            panLfo.connect(panDepth);
            panDepth.connect(pan.pan);
            panLfo.start();
        } else {
            gain.connect(this._master);
        }
        src.start();

        // Slow gusting: an LFO wandering the filter centre. Depth is
        // driven per frame from speed in update().
        const lfo = ctx.createOscillator();
        lfo.type = "sine";
        lfo.frequency.value = 0.07;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 45;
        lfo.connect(lfoDepth);
        lfoDepth.connect(filter.frequency);
        lfo.start();

        // High hiss layer: separate loop offset so it decorrelates from
        // the main wind band. Level stays at zero until speed climbs.
        const hissSrc = ctx.createBufferSource();
        hissSrc.buffer = this._noiseBuffer;
        hissSrc.loop = true;
        const hissFilter = ctx.createBiquadFilter();
        hissFilter.type = "bandpass";
        hissFilter.frequency.value = 2600;
        hissFilter.Q.value = 0.8;
        const hissGain = ctx.createGain();
        hissGain.gain.value = 0;
        hissSrc.connect(hissFilter);
        hissFilter.connect(hissGain);
        hissGain.connect(this._master);
        hissSrc.start(0, 1.3);

        this._windFilter = filter;
        this._windGain = gain;
        this._windHissFilter = hissFilter;
        this._windHissGain = hissGain;
        this._windLfoDepth = lfoDepth;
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
        filter.frequency.value = 80;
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

        this._rumbleFilter = filter;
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
