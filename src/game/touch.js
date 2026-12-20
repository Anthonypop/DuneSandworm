/**
 * Touch controls for SANDWORM. Employee 25, Mobile and Touch Check.
 *
 * On-screen buttons: steer left, steer right, boost, brake, breach, and one
 * ability button that cycles 1 to 5. The buttons appear only on touch
 * devices. A desktop with a mouse gets no DOM and no behaviour change.
 *
 * Why apply() exists:
 * pollInput() in core/input.js overwrites moveX, moveZ, moving, and sprint
 * from the keyboard every frame. A touch handler that wrote those fields
 * directly would see its work erased by the next poll. So this class keeps
 * its own held and queued state, and the CEO calls apply() once per frame
 * straight after pollInput(). apply() merges touch into the shared input
 * struct, and the game systems then read the merged values that same frame.
 *
 * Edge fields work the same way. Breach and ability taps queue here, then
 * apply() writes breachPressed and spellPressed for exactly one frame.
 * endFrame() clears both fields at the end of that frame, after the
 * controller and the spell system have read them. Writing the edge fields
 * straight from a pointer handler would race endFrame() and could lose a
 * tap that lands between the system updates and the clear.
 *
 * Ability 2 needs one extra field. The spell system ignores
 * spellPressed 2 and polls spellHeld2 for the held Ribbon cast, so while
 * the ability button stays down on ability 2, apply() also holds
 * spellHeld2 true and releases it when the finger lifts.
 *
 * CEO wiring, in src/main.js:
 *   import { TouchControls } from "./game/touch.js";
 *   const touch = new TouchControls(input);
 *   // inside the run loop, before character.update(dt, rig):
 *   pollInput();
 *   touch.apply();
 *
 * No change to core/input.js is needed for this design.
 */

/** True when the primary pointer is coarse, the usual phone and tablet sign. */
export function isTouchDevice() {
    if (typeof window === "undefined") return false;
    if (typeof window.matchMedia === "function") {
        if (window.matchMedia("(pointer: coarse)").matches) return true;
    }
    return "ontouchstart" in window;
}

const STYLE_ID = "sw-touch-style";

const CSS = `
.sw-touch {
    position: fixed;
    inset: 0;
    z-index: 40;
    pointer-events: none;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    font-family: Georgia, "Times New Roman", serif;
}
.sw-touch-cluster {
    position: absolute;
    bottom: calc(18px + env(safe-area-inset-bottom, 0px));
    display: flex;
    gap: 14px;
}
.sw-touch-left {
    left: calc(18px + env(safe-area-inset-left, 0px));
    align-items: flex-end;
}
.sw-touch-right {
    right: calc(18px + env(safe-area-inset-right, 0px));
    display: grid;
    grid-template-columns: repeat(2, auto);
    gap: 12px;
}
.sw-touch-btn {
    pointer-events: auto;
    touch-action: none;
    min-width: 72px;
    min-height: 72px;
    padding: 10px 14px;
    border: 1px solid rgba(232, 213, 183, 0.65);
    border-radius: 50%;
    background: rgba(26, 20, 14, 0.42);
    color: #e8d5b7;
    font-family: inherit;
    font-size: 13px;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    text-align: center;
    cursor: pointer;
}
.sw-touch-btn .sw-touch-sub {
    display: block;
    margin-top: 3px;
    font-size: 17px;
    letter-spacing: 0.08em;
    color: #ff8a3d;
}
.sw-touch-btn.sw-touch-on {
    background: rgba(232, 106, 23, 0.78);
    border-color: #ffb37a;
    color: #fff4e2;
}
.sw-touch-btn.sw-touch-on .sw-touch-sub {
    color: #fff4e2;
}
.sw-touch-steer {
    min-width: 84px;
    min-height: 84px;
    font-size: 26px;
    letter-spacing: 0;
}
`;

export class TouchControls {
    /**
     * @param {object} input shared input struct from core/input.js
     * @param {{ parent?: HTMLElement }} [options] mount point, defaults to body
     */
    constructor(input, options) {
        if (!input || typeof input !== "object") {
            throw new TypeError("TouchControls needs the shared input struct");
        }
        this.input = input;
        this._parent = options?.parent ?? null;

        // Held state per button. Sets of pointer ids, so two fingers on one
        // button and fingers on several buttons all read correctly.
        this._pointers = {
            left: new Set(),
            right: new Set(),
            boost: new Set(),
            brake: new Set(),
            breach: new Set(),
            ability: new Set(),
        };
        this._pendingBreach = 0;
        this._spellQueue = [];
        this._nextAbility = 1;
        this._ribbonHeld = false;
        this._ribbonReleased = false;
        this._ribbonMinFrames = 0;
        this._ribbonLatched = false;

        this._root = null;
        this._abilitySub = null;
        this._buttons = Object.create(null);
        this._disposed = false;
        this._onFirstTouch = null;
        this._coarseQuery = null;
        this._onCoarseChange = null;
        this._onBlur = null;
        this._onVisibility = null;

        if (typeof document === "undefined") return;

        if (isTouchDevice()) {
            this._mountWhenReady();
        } else {
            // Hybrid hardware can report a fine pointer and still take
            // touch. Reveal the buttons on the first real touch, and stay
            // fully absent on a plain desktop until then.
            this._onFirstTouch = () => this._mountWhenReady();
            window.addEventListener("touchstart", this._onFirstTouch, {
                passive: true,
            });
            if (typeof window.matchMedia === "function") {
                this._coarseQuery = window.matchMedia("(pointer: coarse)");
                this._onCoarseChange = (e) => {
                    if (e.matches) this._mountWhenReady();
                };
                if (typeof this._coarseQuery.addEventListener === "function") {
                    this._coarseQuery.addEventListener(
                        "change",
                        this._onCoarseChange
                    );
                }
            }
        }
    }

    /** True once the buttons are on screen. */
    get enabled() {
        return this._root !== null;
    }

    /** Ability number the next tap will cast, 1 to 5. */
    get nextAbility() {
        return this._nextAbility;
    }

    /**
     * Merge touch state into the shared input struct. Call once per frame,
     * straight after pollInput() and before any system reads input.
     * With no finger down and nothing queued, this writes nothing, so
     * keyboard and mouse play stays exactly as pollInput() left it.
     */
    apply() {
        const input = this.input;

        if (this._pendingBreach > 0) {
            this._pendingBreach -= 1;
            input.breachPressed = true;
        }

        if (this._spellQueue.length > 0 && !input.spellPressed) {
            input.spellPressed = this._spellQueue.shift();
        }

        if (this._ribbonHeld) {
            input.spellHeld2 = true;
            this._ribbonLatched = true;
            // A quick tap on ability 2 still gets a few frames of Ribbon.
            if (this._ribbonMinFrames > 0) this._ribbonMinFrames -= 1;
            else if (this._ribbonReleased) {
                this._ribbonHeld = false;
                this._ribbonReleased = false;
            }
        } else if (this._ribbonLatched) {
            input.spellHeld2 = false;
            this._ribbonLatched = false;
        }

        const left = this._pointers.left.size > 0;
        const right = this._pointers.right.size > 0;
        const boost = this._pointers.boost.size > 0;
        const brake = this._pointers.brake.size > 0;

        // Brake wins over boost. Boost alone gives forward thrust plus
        // sprint, matching W plus Shift on the keyboard. Brake alone gives
        // pull-back, matching S, and kills sprint for that frame.
        if (brake) input.sprint = false;
        else if (boost) input.sprint = true;

        const tx = (right ? 1 : 0) - (left ? 1 : 0);
        const tz = (boost ? 1 : 0) - (brake ? 1 : 0);
        if (tx === 0 && tz === 0) return;

        // Add touch axes onto the keyboard axes pollInput() just wrote,
        // then clamp to the same unit disc pollInput() uses.
        let x = input.moveX + tx;
        let z = input.moveZ + tz;
        if (x > 1) x = 1;
        else if (x < -1) x = -1;
        if (z > 1) z = 1;
        else if (z < -1) z = -1;
        const len = Math.sqrt(x * x + z * z);
        if (len > 1) {
            x /= len;
            z /= len;
        }
        input.moveX = x;
        input.moveZ = z;
        input.moving = len > 0.001;
    }

    /** Remove the buttons and every listener. Safe to call twice. */
    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this._clearAll();
        if (this._ribbonLatched) {
            this.input.spellHeld2 = false;
            this._ribbonLatched = false;
        }
        if (typeof window !== "undefined") {
            if (this._onFirstTouch) {
                window.removeEventListener("touchstart", this._onFirstTouch);
            }
            if (this._onBlur) window.removeEventListener("blur", this._onBlur);
        }
        if (this._coarseQuery && this._onCoarseChange) {
            if (typeof this._coarseQuery.removeEventListener === "function") {
                this._coarseQuery.removeEventListener(
                    "change",
                    this._onCoarseChange
                );
            }
        }
        if (typeof document !== "undefined" && this._onVisibility) {
            document.removeEventListener(
                "visibilitychange",
                this._onVisibility
            );
        }
        if (this._root) this._root.remove();
        this._root = null;
        this._buttons = Object.create(null);
        this._abilitySub = null;
    }

    _mountWhenReady() {
        if (this._disposed || this._root) return;
        if (typeof document === "undefined") return;
        if (!document.body) {
            document.addEventListener(
                "DOMContentLoaded",
                () => this._mountWhenReady(),
                { once: true }
            );
            return;
        }
        this._mount();
    }

    _mount() {
        if (this._onFirstTouch) {
            window.removeEventListener("touchstart", this._onFirstTouch);
            this._onFirstTouch = null;
        }

        if (!document.getElementById(STYLE_ID)) {
            const style = document.createElement("style");
            style.id = STYLE_ID;
            style.textContent = CSS;
            document.head.appendChild(style);
        }

        const root = document.createElement("div");
        root.className = "sw-touch";
        root.setAttribute("aria-label", "Touch controls");

        const leftCluster = document.createElement("div");
        leftCluster.className = "sw-touch-cluster sw-touch-left";
        leftCluster.appendChild(
            this._makeButton("left", "‹", null, "Steer left", true)
        );
        leftCluster.appendChild(
            this._makeButton("right", "›", null, "Steer right", true)
        );

        const rightCluster = document.createElement("div");
        rightCluster.className = "sw-touch-cluster sw-touch-right";
        rightCluster.appendChild(
            this._makeButton("boost", "Boost", null, "Boost", false)
        );
        rightCluster.appendChild(
            this._makeButton("breach", "Breach", null, "Breach", false)
        );
        rightCluster.appendChild(
            this._makeButton("brake", "Brake", null, "Brake", false)
        );
        const ability = this._makeButton(
            "ability",
            "Ability",
            String(this._nextAbility),
            "Cast ability, cycles 1 to 5",
            false
        );
        this._abilitySub = ability.querySelector(".sw-touch-sub");
        rightCluster.appendChild(ability);

        root.appendChild(leftCluster);
        root.appendChild(rightCluster);
        (this._parent ?? document.body).appendChild(root);
        this._root = root;

        // A finger can vanish through an OS gesture or a tab switch with no
        // pointerup. Clear held state so the worm never runs away.
        this._onBlur = () => this._clearAll();
        window.addEventListener("blur", this._onBlur);
        this._onVisibility = () => {
            if (document.hidden) this._clearAll();
        };
        document.addEventListener("visibilitychange", this._onVisibility);
    }

    _makeButton(name, label, sub, ariaLabel, steer) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = steer ? "sw-touch-btn sw-touch-steer" : "sw-touch-btn";
        btn.tabIndex = -1;
        btn.setAttribute("aria-label", ariaLabel);
        btn.textContent = label;
        if (sub !== null) {
            const subEl = document.createElement("span");
            subEl.className = "sw-touch-sub";
            subEl.textContent = sub;
            btn.appendChild(subEl);
        }
        this._buttons[name] = btn;

        btn.addEventListener("pointerdown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            try {
                btn.setPointerCapture(e.pointerId);
            } catch {
                // Capture is a nicety. Held state still tracks by pointer id.
            }
            const set = this._pointers[name];
            const fresh = !set.has(e.pointerId);
            set.add(e.pointerId);
            btn.classList.add("sw-touch-on");
            if (!fresh) return;
            if (name === "breach") {
                this._pendingBreach += 1;
            } else if (name === "ability") {
                this._queueAbility();
            }
        });

        const release = (e) => {
            e.preventDefault();
            e.stopPropagation();
            this._pointers[name].delete(e.pointerId);
            if (this._pointers[name].size === 0) {
                btn.classList.remove("sw-touch-on");
                if (name === "ability") this._ribbonReleased = true;
            }
        };
        btn.addEventListener("pointerup", release);
        btn.addEventListener("pointercancel", release);
        btn.addEventListener("lostpointercapture", release);
        btn.addEventListener("contextmenu", (e) => e.preventDefault());
        return btn;
    }

    _queueAbility() {
        const ability = this._nextAbility;
        this._spellQueue.push(ability);
        if (ability === 2) {
            this._ribbonHeld = true;
            this._ribbonReleased = false;
            this._ribbonMinFrames = 3;
        }
        this._nextAbility = (ability % 5) + 1;
        if (this._abilitySub) {
            this._abilitySub.textContent = String(this._nextAbility);
        }
    }

    _clearAll() {
        for (const name in this._pointers) this._pointers[name].clear();
        for (const name in this._buttons) {
            this._buttons[name].classList.remove("sw-touch-on");
        }
        this._pendingBreach = 0;
        this._spellQueue.length = 0;
        this._ribbonHeld = false;
        this._ribbonReleased = false;
        this._ribbonMinFrames = 0;
    }
}
