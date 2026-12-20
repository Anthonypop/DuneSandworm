/**
 * Raw input state. Everything lands in one mutable struct that systems poll.
 * No events fire into game code and nothing allocates per frame.
 *
 * Mouse look uses pointer lock, which frees the right button for surf.
 * Space breaches the worm, M toggles mute, R restarts the run.
 * Edge flags (breachPressed, mutePressed, restartPressed) are set on keydown
 * and cleared by endFrame, so each press is seen exactly once. Held flags
 * (breach, surf, sprint, spellHeld2) stay true while the key stays down.
 *
 * Round 2 feel work keeps this struct identical. Wheel deltas normalise
 * across deltaMode units so line-mode mice and trackpads zoom at the same
 * pace as pixel-mode wheels, and per-event look spikes get capped before
 * the camera smoothing reservoir spreads them over a few frames.
 */

export const input = {
    // Movement axes, camera-relative, already normalised to a unit disc.
    moveX: 0,
    moveZ: 0,
    moving: false,

    // Accumulated mouse delta since last `endFrame()`, in radians.
    lookX: 0,
    lookY: 0,

    // Zoom, consumed by the camera rig.
    zoomDelta: 0,

    surf: false, // RMB held
    sprint: false, // shift

    /** Space held. True for as long as the key stays down. */
    breach: false,
    /** Space edge. True only on the frame the key goes down. */
    breachPressed: false,
    /** KeyM edge. True only on the frame the key goes down. */
    mutePressed: false,
    /** KeyR edge. True only on the frame the key goes down. */
    restartPressed: false,

    /** @type {number} 0 = none, else 1..5. Set on keydown, cleared each frame. */
    spellPressed: 0,
    /** @type {boolean} spell 2 (Ribbon) is a held cast */
    spellHeld2: false,

    locked: false,
};

const keys = Object.create(null);

const LOOK_SCALE = 0.0022;

/** Per-event mouse cap in pixels. Pointer lock occasionally reports a
 * huge single movement on some systems; capping keeps one bad event from
 * spinning the camera. Real fast flicks arrive as many events and pass
 * through untouched. */
const LOOK_EVENT_CAP = 240;

/** Wheel scale after deltaMode normalisation, in zoomDelta units per
 * pixel. One standard 100 px notch lands near 0.16. */
const WHEEL_SCALE = 0.0016;
/** Per-event zoom cap, so a page-mode wheel step stays one strong notch
 * of travel instead of slamming the arm to a limit. */
const WHEEL_EVENT_CAP = 0.32;

/** @type {(() => void)|null} */
let onToggleOverlay = null;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ onToggleOverlay?: () => void }} [hooks]
 */
export function initInput(canvas, hooks) {
    onToggleOverlay = hooks?.onToggleOverlay ?? null;

    canvas.addEventListener("click", () => {
        if (!input.locked) canvas.requestPointerLock();
    });

    document.addEventListener("pointerlockchange", () => {
        input.locked = document.pointerLockElement === canvas;
        if (!input.locked) {
            // Drop held state so the character stays put while unfocused.
            // Pending look and zoom clear too, so relocking starts clean.
            for (const k in keys) keys[k] = false;
            input.surf = false;
            input.breach = false;
            input.spellHeld2 = false;
            input.lookX = 0;
            input.lookY = 0;
            input.zoomDelta = 0;
        }
    });

    document.addEventListener("mousemove", (e) => {
        if (!input.locked) return;
        input.lookX += clampAbs(e.movementX, LOOK_EVENT_CAP) * LOOK_SCALE;
        input.lookY += clampAbs(e.movementY, LOOK_EVENT_CAP) * LOOK_SCALE;
    });

    canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    document.addEventListener("mousedown", (e) => {
        if (!input.locked) return;
        if (e.button === 2) input.surf = true;
    });

    document.addEventListener("mouseup", (e) => {
        if (e.button === 2) input.surf = false;
    });

    document.addEventListener(
        "wheel",
        (e) => {
            if (!input.locked) return;
            e.preventDefault();
            // Normalise deltaMode: 0 pixels, 1 lines, 2 pages. Line-mode
            // mice report about 3 per notch and page-mode about 1, so raw
            // values would zoom at wildly different speeds per device.
            const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
            input.zoomDelta += clampAbs(e.deltaY * unit * WHEEL_SCALE, WHEEL_EVENT_CAP);
        },
        { passive: false }
    );

    window.addEventListener("keydown", (e) => {
        // Overlay toggle works whether or not the pointer is locked.
        if (e.code === "F1" || e.code === "Backquote") {
            e.preventDefault();
            onToggleOverlay?.();
            return;
        }
        // Space would scroll the page and re-trigger any focused button.
        if (e.code === "Space") e.preventDefault();
        if (e.repeat) return;
        keys[e.code] = true;

        if (e.code === "Space") {
            input.breach = true;
            input.breachPressed = true;
        } else if (e.code === "KeyM") {
            input.mutePressed = true;
        } else if (e.code === "KeyR") {
            input.restartPressed = true;
        }

        const n = SPELL_KEYS[e.code];
        if (n) {
            input.spellPressed = n;
            if (n === 2) input.spellHeld2 = true;
        }
    });

    window.addEventListener("keyup", (e) => {
        if (e.code === "Space") {
            e.preventDefault();
            input.breach = false;
        }
        keys[e.code] = false;
        if (SPELL_KEYS[e.code] === 2) input.spellHeld2 = false;
    });

    window.addEventListener("blur", () => {
        for (const k in keys) keys[k] = false;
        input.surf = false;
        input.breach = false;
        input.spellHeld2 = false;
        input.lookX = 0;
        input.lookY = 0;
        input.zoomDelta = 0;
    });
}

/** Clamp a signed value to a symmetric cap, preserving direction. */
function clampAbs(v, cap) {
    return v > cap ? cap : v < -cap ? -cap : v;
}

const SPELL_KEYS = {
    Digit1: 1,
    Digit2: 2,
    Digit3: 3,
    Digit4: 4,
    Digit5: 5,
};

/** Resolve held keys into movement axes. Called once per frame before update. */
export function pollInput() {
    let x = 0;
    let z = 0;
    if (keys.KeyW || keys.ArrowUp) z += 1;
    if (keys.KeyS || keys.ArrowDown) z -= 1;
    if (keys.KeyD || keys.ArrowRight) x += 1;
    if (keys.KeyA || keys.ArrowLeft) x -= 1;

    // Clamp to a unit disc so diagonals aren't faster.
    const len = Math.sqrt(x * x + z * z);
    if (len > 1) {
        x /= len;
        z /= len;
    }
    input.moveX = x;
    input.moveZ = z;
    input.moving = len > 0.001;
    input.sprint = !!(keys.ShiftLeft || keys.ShiftRight);
    // Held breach also resolves from the key table, so a press that lands
    // between polls still reads as held. The OR keeps a breach flag written
    // by touch controls alive. Keyup, blur, and pointer unlock clear it.
    input.breach = input.breach || !!keys.Space;
}

/**
 * Clear per-frame accumulators and edge flags. Called at the very end of
 * the frame. Held flags (breach, surf, sprint, spellHeld2) survive, since
 * they describe keys that are still physically down.
 */
export function endFrame() {
    input.lookX = 0;
    input.lookY = 0;
    input.zoomDelta = 0;
    input.spellPressed = 0;
    input.breachPressed = false;
    input.mutePressed = false;
    input.restartPressed = false;
}

export function isDown(code) {
    return !!keys[code];
}
