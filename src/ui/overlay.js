/**
 * Settings + performance overlay, desert palette. Hidden by default,
 * toggled with F1 / backtick.
 *
 * This is the only UI in the demo. It is built once from `SCHEMA`; the readouts
 * refresh on a 4 Hz timer rather than per frame, because formatting numbers into
 * strings 90 times a second is steady garbage for no benefit. The frame graph
 * redraws at 20 Hz, fast enough to watch a hitch appear, cheap enough to
 * ignore.
 */

import { S, SCHEMA, set, applyPreset } from "../core/settings.js";
import { stats, systemMs, FrameGraph, spikes, resetSpikes } from "../core/perf.js";

const CSS = `
#ov {
  position: fixed; top: 0; right: 0; bottom: 0; z-index: 80;
  width: 336px; display: none;
  font: 400 11px/1.5 ui-monospace, "SF Mono", "Cascadia Mono", Menlo, monospace;
  color: #efdcba;
  background: linear-gradient(180deg, rgba(46, 27, 13, 0.92), rgba(20, 13, 8, 0.92) 220px);
  backdrop-filter: blur(18px) saturate(1.25);
  border-left: 1px solid rgba(232, 118, 45, 0.28);
  box-shadow: -18px 0 44px rgba(10, 5, 2, 0.45);
  overflow-y: auto; overscroll-behavior: contain;
  padding: 14px 16px 40px;
}
#ov.show { display: block; }
#ov::-webkit-scrollbar { width: 8px; }
#ov::-webkit-scrollbar-thumb { background: rgba(222,164,92,0.16); border-radius: 4px; }

#ov h2 {
  font-family: Georgia, "Times New Roman", serif;
  font-size: 11px; font-weight: 500; letter-spacing: 0.24em; text-transform: uppercase;
  color: #d8a860; margin: 22px 0 8px; padding-bottom: 6px;
  border-bottom: 1px solid rgba(232, 118, 45, 0.20);
}
#ov h2:first-child { margin-top: 0; }

#ov .hdr {
  display: flex; align-items: baseline; justify-content: space-between;
  margin-bottom: 12px;
}
#ov .hdr b { font-family: Georgia, "Times New Roman", serif;
  font-size: 14px; font-weight: 600; letter-spacing: 0.34em; color: #f4e6c8; }
#ov .hdr i { font-style: normal; font-size: 9px; letter-spacing: 0.14em; color: #8a7355; }

#ov canvas { width: 100%; height: 66px; display: block;
  background: rgba(0,0,0,0.32); border: 1px solid rgba(222,164,92,0.10); border-radius: 3px; }

#ov .nums { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 10px; margin-top: 8px; }
#ov .num { display: flex; justify-content: space-between; }
#ov .num span:first-child { color: #b08d5f; }
#ov .num span:last-child { font-variant-numeric: tabular-nums; color: #eedcbc; }
#ov .num.warn span:last-child { color: #e8b04f; }
#ov .num.bad  span:last-child { color: #e85d2d; }

#ov .hint { color: #a98a63; font-size: 10px; line-height: 1.45; margin: 2px 0 8px; }
#ov .row { display: flex; align-items: center; gap: 8px; margin: 3px -6px; padding: 2px 6px; border-radius: 4px; }
#ov .row:hover { background: rgba(232, 118, 45, 0.07); }
#ov .row > label { flex: 0 0 116px; color: #dcbf94; cursor: default; }
#ov .row > .val { flex: 0 0 46px; text-align: right; font-variant-numeric: tabular-nums; color: #ffe3b3;
  background: rgba(0,0,0,0.28); border-radius: 3px; padding: 1px 4px; }

#ov input[type=range] { flex: 1; min-width: 0; -webkit-appearance: none; appearance: none;
  height: 3px; border-radius: 2px; outline: none; cursor: pointer;
  background: linear-gradient(90deg, #e8762d var(--fill, 50%), rgba(222,164,92,0.20) var(--fill, 50%)); }
#ov input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; appearance: none;
  width: 12px; height: 12px; border-radius: 50%; background: #ffb066; cursor: grab;
  border: 1px solid rgba(70, 34, 8, 0.8); box-shadow: 0 0 9px rgba(232,118,45,0.65); }
#ov input[type=range]::-moz-range-thumb { width: 12px; height: 12px; border-radius: 50%;
  background: #ffb066; border: 1px solid rgba(70, 34, 8, 0.8); cursor: grab; }
#ov input[type=range]::-webkit-slider-thumb:active { cursor: grabbing; background: #ffd9a8; }

#ov .tog { flex: 1; display: flex; align-items: center; justify-content: flex-end; }
#ov .sw { width: 28px; height: 16px; border: 0; padding: 0; border-radius: 8px; background: rgba(222,164,92,0.18);
  position: relative; cursor: pointer; transition: background 140ms ease; flex: none; }
#ov .sw::after { content: ""; position: absolute; top: 3px; left: 3px; width: 10px; height: 10px;
  border-radius: 50%; background: #9c8464; transition: transform 140ms cubic-bezier(0.4,0,0.2,1), background 140ms ease; }
#ov .sw.on { background: rgba(232,118,45,0.55); }
#ov .sw.on::after { transform: translateX(12px); background: #ffe3b3; }

#ov select { flex: 1; background: rgba(0,0,0,0.35); color: #eedcbc;
  border: 1px solid rgba(222,164,92,0.16); border-radius: 3px; padding: 2px 5px;
  font: inherit; outline: none; cursor: pointer; }

#ov .presets { display: flex; gap: 6px; margin-top: 4px; }
#ov .presets button { flex: 1; background: rgba(222,164,92,0.07); color: #dcbf94;
  border: 1px solid rgba(222,164,92,0.18); border-radius: 4px; padding: 6px 2px;
  font: inherit; letter-spacing: 0.06em; cursor: pointer; transition: all 140ms ease; }
#ov .presets button b { display: block; font-size: 11px; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; }
#ov .presets button small { display: block; margin-top: 1px; font-size: 9px; color: #a98a63; letter-spacing: 0.02em; }
#ov .presets button:hover { background: rgba(232,118,45,0.16); color: #ffe3b3; }
#ov .presets button.on { background: rgba(232,118,45,0.30); color: #ffe9c4; border-color: #e8762d;
  box-shadow: inset 0 0 0 1px rgba(255,176,102,0.35), 0 0 12px rgba(232,118,45,0.22); }
#ov .presets button.on small { color: #ffd9a8; }

#ov .budget { margin-top: 4px; }
#ov .budget .num span:last-child { color: #d8bd8f; }

#ov .nums.one { grid-template-columns: 1fr; gap: 1px; }
/* white-space: pre so the sign-padding in fmt2 survives, without it the
   columns shift by a character every time a coordinate crosses zero. */
#ov .cam .num span:last-child { color: #f0b26b; letter-spacing: 0.02em; white-space: pre; }
#ov button:focus-visible, #ov select:focus-visible, #ov input[type=range]:focus-visible {
  outline: 1px solid #e8762d; outline-offset: 2px; }
#ov .pose { margin-top: 7px; padding: 6px 7px; border-radius: 3px;
  background: rgba(0,0,0,0.34); border: 1px solid rgba(222,164,92,0.10);
  color: #c2a173; font-size: 10px; line-height: 1.45; word-break: break-all;
  user-select: text; cursor: text; }
`;

export class Overlay {
    /**
     * @param {{ rig?: import("../core/camera.js").CameraRig,
     *           character?: import("../character/controller.js").CharacterController }} [refs]
     *   Live systems the debug readouts sample. Optional so the overlay can be
     *   constructed before they exist; see `attach()`.
     */
    constructor(refs) {
        const style = document.createElement("style");
        style.textContent = CSS;
        document.head.appendChild(style);

        const el = document.createElement("div");
        el.id = "ov";
        document.body.appendChild(el);
        this.el = el;

        this.visible = false;

        // --------------------------------------------------------- header
        const hdr = document.createElement("div");
        hdr.className = "hdr";
        hdr.innerHTML = "<b>SANDWORM</b><i>F1 to close</i>";
        el.appendChild(hdr);
        const intro = document.createElement("div");
        intro.className = "hint";
        intro.textContent = "Desert settings. Drag a slider and the sand, sun and spice glow change at once.";
        el.appendChild(intro);

        // ----------------------------------------------------- frame graph
        const cv = document.createElement("canvas");
        cv.width = 304;
        cv.height = 66;
        el.appendChild(cv);
        this.graph = new FrameGraph(cv);

        // --------------------------------------------------------- numbers
        const nums = document.createElement("div");
        nums.className = "nums";
        el.appendChild(nums);

        /** @type {Record<string, HTMLElement>} */
        this.readouts = {};
        this._mkNum(nums, "fps", "fps");
        this._mkNum(nums, "fpsLow", "1% low");
        this._mkNum(nums, "median", "median");
        this._mkNum(nums, "p99", "99th");
        this._mkNum(nums, "gpu", "gpu ms");
        this._mkNum(nums, "draws", "draws");
        this._mkNum(nums, "tris", "tris");
        this._mkNum(nums, "spikes", "spikes");
        this._mkNum(nums, "res", "res");

        // ---------------------------------------------------- frame budget
        const bh = document.createElement("h2");
        bh.textContent = "Frame budget";
        el.appendChild(bh);
        const budget = document.createElement("div");
        budget.className = "nums budget";
        el.appendChild(budget);
        this.budgetEl = budget;
        /** @type {Map<string, HTMLElement>} */
        this.budgetRows = new Map();

        // --------------------------------------------------------- camera
        // Debug readout for framing a view and reproducing it later: everything
        // the pose line below needs, in the units the rig actually stores.
        this.rig = refs?.rig ?? null;
        this.character = refs?.character ?? null;

        const ch = document.createElement("h2");
        ch.textContent = "Camera";
        el.appendChild(ch);
        const cam = document.createElement("div");
        cam.className = "nums one cam";
        el.appendChild(cam);
        this._mkNum(cam, "camPos", "eye");
        this._mkNum(cam, "camAng", "yaw / pitch");
        this._mkNum(cam, "camArm", "arm / fov");
        this._mkNum(cam, "chrPos", "rider");
        this._mkNum(cam, "chrMot", "speed / facing");

        const pose = document.createElement("div");
        pose.className = "pose";
        pose.textContent = "-";
        el.appendChild(pose);
        this.poseEl = pose;

        const pb = document.createElement("div");
        pb.className = "presets";
        el.appendChild(pb);
        const copy = document.createElement("button");
        copy.textContent = "copy pose";
        copy.onclick = () => this._copyPose(copy);
        pb.appendChild(copy);

        // -------------------------------------------------------- presets
        const ph = document.createElement("h2");
        ph.textContent = "Quality preset";
        el.appendChild(ph);
        const phint = document.createElement("div");
        phint.className = "hint";
        phint.textContent = "One tap sets many sliders at once. The lit button is active. Drag any slider after to fine tune.";
        el.appendChild(phint);
        const pr = document.createElement("div");
        pr.className = "presets";
        el.appendChild(pr);
        this.presetBtns = {};
        const presetWords = {
            low: ["Low", "fastest"],
            medium: ["Medium", "balanced"],
            high: ["High", "prettiest"],
        };
        for (const name of ["low", "medium", "high"]) {
            const b = document.createElement("button");
            b.type = "button";
            b.innerHTML = "<b>" + presetWords[name][0] + "</b><small>" + presetWords[name][1] + "</small>";
            b.title = "Apply the " + name + " quality preset";
            b.setAttribute("aria-label", "Apply " + name + " quality preset, " + presetWords[name][1]);
            b.onclick = () => {
                applyPreset(name);
                this._syncPresets();
                this._syncWidgets();
            };
            pr.appendChild(b);
            this.presetBtns[name] = b;
        }
        this._syncPresets();

        // ------------------------------------------------------- controls
        /** @type {Array<{k:string, sync:() => void}>} */
        this.widgets = [];
        for (let g = 0; g < SCHEMA.length; g++) this._mkGroup(SCHEMA[g]);

        // Cached number formatting so the 4 Hz refresh reuses one buffer path.
        this._lastText = Object.create(null);
        this._acc = 0;
        this._graphAcc = 0;
        this._camAcc = 0;
        this._pose = "";
    }

    /**
     * Late-bind the systems the camera readout samples.
     * @param {{ rig?: any, character?: any }} refs
     */
    attach(refs) {
        if (refs.rig) this.rig = refs.rig;
        if (refs.character) this.character = refs.character;
    }

    _mkNum(parent, key, label) {
        const d = document.createElement("div");
        d.className = "num";
        const a = document.createElement("span");
        a.textContent = label;
        const b = document.createElement("span");
        b.textContent = "-";
        d.appendChild(a);
        d.appendChild(b);
        parent.appendChild(d);
        this.readouts[key] = b;
        this.readouts[key + "_row"] = d;
    }

    _mkGroup(group) {
        const h = document.createElement("h2");
        h.textContent = GROUP_LABELS[group.group] || displayLabel(group.group);
        this.el.appendChild(h);
        const ghint = GROUP_HINTS[group.group];
        if (ghint) {
            const d = document.createElement("div");
            d.className = "hint";
            d.textContent = ghint;
            this.el.appendChild(d);
        }

        for (let i = 0; i < group.items.length; i++) {
            const it = group.items[i];
            const row = document.createElement("div");
            row.className = "row";
            const lab = document.createElement("label");
            lab.textContent = displayLabel(it.l, it.k);
            lab.title = lab.textContent;
            row.appendChild(lab);

            if (it.t === "f") {
                const r = document.createElement("input");
                r.type = "range";
                r.min = String(it.min);
                r.max = String(it.max);
                r.step = String(it.step);
                r.value = String(S[it.k]);
                r.setAttribute("aria-label", lab.textContent);
                paintRange(r, it);
                const v = document.createElement("span");
                v.className = "val";
                v.textContent = fmtNum(S[it.k], it.step);
                r.oninput = () => {
                    const n = parseFloat(r.value);
                    set(it.k, n);
                    paintRange(r, it);
                    v.textContent = fmtNum(n, it.step);
                };
                row.appendChild(r);
                row.appendChild(v);
                this.widgets.push({
                    k: it.k,
                    sync: () => {
                        r.value = String(S[it.k]);
                        paintRange(r, it);
                        v.textContent = fmtNum(S[it.k], it.step);
                    },
                });
            } else if (it.t === "b") {
                const wrap = document.createElement("div");
                wrap.className = "tog";
                const sw = document.createElement("button");
                sw.type = "button";
                sw.className = "sw" + (S[it.k] ? " on" : "");
                sw.setAttribute("aria-label", lab.textContent);
                sw.setAttribute("aria-pressed", String(!!S[it.k]));
                sw.onclick = () => {
                    const n = !S[it.k];
                    set(it.k, n);
                    sw.classList.toggle("on", n);
                    sw.setAttribute("aria-pressed", String(n));
                };
                wrap.appendChild(sw);
                row.appendChild(wrap);
                this.widgets.push({
                    k: it.k,
                    sync: () => {
                        sw.classList.toggle("on", !!S[it.k]);
                        sw.setAttribute("aria-pressed", String(!!S[it.k]));
                    },
                });
            } else if (it.t === "e") {
                const sel = document.createElement("select");
                sel.setAttribute("aria-label", lab.textContent);
                for (let o = 0; o < it.opts.length; o++) {
                    const op = document.createElement("option");
                    op.value = it.opts[o];
                    op.textContent = OPTION_LABELS[it.opts[o]] || it.opts[o];
                    sel.appendChild(op);
                }
                sel.value = String(S[it.k]);
                sel.onchange = () => set(it.k, sel.value);
                row.appendChild(sel);
                this.widgets.push({ k: it.k, sync: () => (sel.value = String(S[it.k])) });
            }

            this.el.appendChild(row);
        }
    }

    _syncPresets() {
        for (const k in this.presetBtns) {
            const on = S.preset === k;
            this.presetBtns[k].classList.toggle("on", on);
            this.presetBtns[k].setAttribute("aria-pressed", String(on));
        }
    }

    _syncWidgets() {
        for (let i = 0; i < this.widgets.length; i++) this.widgets[i].sync();
    }

    toggle() {
        this.visible = !this.visible;
        this.el.classList.toggle("show", this.visible);
        if (this.visible) { this._syncPresets(); this._syncWidgets(); }
    }

    /**
     * @param {number} dtMs
     * @param {import("@babylonjs/core/Engines/engine").Engine} engine
     */
    update(dtMs, engine) {
        if (!this.visible) return;

        this._graphAcc += dtMs;
        if (this._graphAcc >= 50) {
            this._graphAcc = 0;
            this.graph.draw();
        }

        // Camera refreshes faster than the perf numbers, at 4 Hz you can't tell
        // which way you nudged the rig.
        this._camAcc += dtMs;
        if (this._camAcc >= 100) {
            this._camAcc = 0;
            this._updateCamera();
        }

        this._acc += dtMs;
        if (this._acc < 250) return;
        this._acc = 0;

        const r = this.readouts;
        this._txt(r.fps, stats.fps.toFixed(0));
        this._txt(r.fpsLow, stats.fpsLow.toFixed(0));
        this._txt(r.median, stats.median.toFixed(2));
        this._txt(r.p99, stats.p99.toFixed(2));
        // A dash rather than 0.00 when the adapter has no timestamp query: an
        // unavailable number and a zero one are not the same claim.
        this._txt(r.gpu, stats.gpuMs > 0 ? stats.gpuMs.toFixed(2) : "-");
        this._txt(r.draws, String(stats.drawCalls));
        this._txt(r.tris, fmtK(stats.triangles));
        this._txt(r.spikes, String(spikes.count));
        this._txt(r.res, engine.getRenderWidth() + "x" + engine.getRenderHeight());

        r.fps_row.className = "num" + (stats.fps < 60 ? " bad" : stats.fps < 88 ? " warn" : "");
        r.fpsLow_row.className = "num" + (stats.fpsLow < 60 ? " bad" : stats.fpsLow < 75 ? " warn" : "");
        r.spikes_row.className = "num" + (spikes.count > 0 ? " warn" : "");

        // Per-system costs, rows are created lazily and then only mutated.
        for (const name in systemMs) {
            let row = this.budgetRows.get(name);
            if (!row) {
                this._mkNum(this.budgetEl, "sys_" + name, name);
                row = this.readouts["sys_" + name];
                this.budgetRows.set(name, row);
            }
            this._txt(row, systemMs[name].toFixed(2));
        }
    }

    // ------------------------------------------------------------- camera
    _updateCamera() {
        const rig = this.rig;
        const r = this.readouts;
        if (!rig) {
            this._txt(r.camPos, "no rig");
            return;
        }

        const p = rig.camera.position;
        this._txt(r.camPos, fmt2(p.x) + "  " + fmt2(p.y) + "  " + fmt2(p.z));
        // Yaw wrapped to a compass reading; pitch signed, positive = looking
        // down, which is the rig's own convention.
        this._txt(
            r.camAng,
            wrapDeg(rig.yaw * RAD).toFixed(1) + "°  " + signDeg(rig.pitch * RAD)
        );
        this._txt(
            r.camArm,
            rig.distance.toFixed(2) + " m  " + (rig.fov * RAD).toFixed(1) + "° v"
        );

        const c = this.character;
        if (c) {
            const q = c.position;
            this._txt(r.chrPos, fmt2(q.x) + "  " + fmt2(q.y) + "  " + fmt2(q.z));
            this._txt(
                r.chrMot,
                c.speed.toFixed(2) + " m/s  " + wrapDeg(c.facing * RAD).toFixed(0) + "°" +
                (c.surf > 0.01 ? "  ride " + c.surf.toFixed(2) : "")
            );
        } else {
            this._txt(r.chrPos, "-");
            this._txt(r.chrMot, "-");
        }

        this._pose = this._poseScript();
        this._txt(this.poseEl, this._pose);
    }

    /** A one-liner that reproduces the current pose. Paste it into the console. */
    _poseScript() {
        const rig = this.rig;
        if (!rig) return "-";
        const c = this.character;
        let s = "const s=SANDWORM;";
        if (c) {
            s +=
                "s.character.position.set(" +
                fmt2(c.position.x) + "," + fmt2(c.position.y) + "," + fmt2(c.position.z) +
                ");s.character.facing=" + c.facing.toFixed(3) + ";";
        }
        s +=
            "s.rig.yaw=" + rig.yaw.toFixed(3) +
            ";s.rig.pitch=" + rig.pitch.toFixed(3) +
            ";s.rig.distance=s.rig.distanceTarget=" + rig.distance.toFixed(2) + ";";
        return s;
    }

    _copyPose(btn) {
        const text = this._pose || this._poseScript();
        const done = (ok) => {
            btn.textContent = ok ? "copied" : "see console";
            if (!ok) console.log(text);
            setTimeout(() => (btn.textContent = "copy pose"), 1200);
        };
        // Clipboard access can be refused (no focus, insecure context); the
        // console fallback still gets the pose out.
        try {
            navigator.clipboard.writeText(text).then(() => done(true), () => done(false));
        } catch {
            done(false);
        }
    }

    /** Only touch the DOM when the string actually changed. */
    _txt(el, s) {
        if (el._v !== s) {
            el._v = s;
            el.textContent = s;
        }
    }

    resetSpikes() {
        resetSpikes();
    }
}


/**
 * Plain desert words for every slider, switch and menu. Lookup runs by
 * setting key first, so a label edit in settings.js keeps the desert words.
 * Setting keys and menu values stay untouched, so saved values and
 * applyPreset keep working exactly as before.
 */
const KEY_LABELS = {
    sunAzimuth: "Sun angle",
    sunElevation: "Sun height",
    sunIntensity: "Sun strength",
    sunTempWarm: "Sun warmth",
    ambientIntensity: "Sky light",
    ambientBlue: "Cool shade",
    fogDensity: "Dust in air",
    fogHeightFalloff: "Dust height fade",
    aerialStrength: "Far dune haze",
    windDirection: "Wind angle",
    windStrength: "Wind strength",
    showMountains: "Far mesas",
    mountainHeight: "Mesa height",
    showLightShafts: "Sun shafts",
    shaftStrength: "Shaft glow",
    glintIntensity: "Grain sparkle",
    glintGrazing: "Low sun sparkle",
    sssStrength: "Warm sand glow",
    sssRadius: "Glow spread",
    detailNormalStrength: "Ripple detail",
    macroHeightScale: "Dune height",
    sastrugiStrength: "Wind ripples",
    deformDepth: "Trench depth",
    deformBerm: "Sand bank height",
    refillRate: "Trench refill",
    wakeHeight: "Trench wall",
    wakeSpray: "Sand plume",
    windStreaks: "Speed streaks",
    streakStrength: "Streak strength",
    showWake: "Show trench walls",
    showSpells: "Show abilities",
    spellLight: "Ability glow",
    spellSpray: "Ability spray",
    waterDepthTint: "Spice pool depth",
    taa: "Smooth edges",
    ssr: "Crystal shine",
    dof: "Soft far dunes",
    bloom: "Spice glow",
    grain: "Film grain",
    sharpen: "Sharp detail",
    tonemap: "Colour curve",
    exposure: "Brightness",
    contrast: "Contrast",
    bloomStrength: "Glow strength",
    grainStrength: "Grain strength",
    sharpenStrength: "Sharpness",
    showTerrain: "Show dunes",
    showCharacter: "Show rider",
    wireframe: "Wireframe",
    freezeTime: "Freeze time",
    resolutionScale: "Render size",
    debugView: "Debug view",
};

const GROUP_LABELS = {
    "Sun & Sky": "Sun and sky",
    Atmosphere: "Dust and air",
    Sand: "Sand surface",
    "Sand Deformation": "Trench in sand",
    "Worm Wake": "Worm trench",
    Abilities: "Spice abilities",
    Post: "Final picture",
    Systems: "World switches",
};

const GROUP_HINTS = {
    "Sun & Sky": "Where the sun sits and how warm its light feels.",
    Atmosphere: "Dust between you and the far dunes.",
    Sand: "Sparkle, ripples and warm glow on the dune face.",
    "Sand Deformation": "The trench the worm ploughs, plus the banks beside it.",
    "Worm Wake": "Sand thrown up and walls left behind the worm.",
    Abilities: "Glow and spray from spice powers.",
    Post: "Last polish on the whole picture.",
    Systems: "Show or hide whole parts of the world.",
};

const OPTION_LABELS = {
    agx: "AgX film",
    aces: "ACES film",
    none: "None",
    beauty: "Normal picture",
    deform: "Trench map",
    normals: "Surface angles",
    depth: "Distance",
    cascades: "Shadow zones",
    footprint: "Ground print",
    fineNormals: "Fine ripples",
    shadow: "Shadow",
    ndotl: "Sun facing",
    shadowMap: "Shadow map",
    albedo: "Sand colour",
};

const LABELS = {
    Snow: "Sand",
    "Snow-surf": "Sand ride",
    Spells: "Abilities",
    "Spell light": "Ability light",
    "Spell spray": "Ability spray",
    "Water depth": "Spice depth",
    "SSR (ice)": "Crystal shine",
    Sastrugi: "Wind ripples",
    "Ambient blue": "Cool shade",
    Character: "Rider",
    "Wake height": "Trench wall",
    "Wake mesh": "Show trench walls",
    Glint: "Grain sparkle",
};

function displayLabel(s, k) {
    if (k && KEY_LABELS[k]) return KEY_LABELS[k];
    if (LABELS[s]) return LABELS[s];
    return s
        .replace(/\bSnow\b/g, "Sand")
        .replace(/\bSpells\b/g, "Abilities")
        .replace(/\bSpell\b/g, "Ability");
}

/** Fill the warm part of a slider track up to its current value. */
function paintRange(r, it) {
    const span = it.max - it.min;
    const pct = span > 0 ? ((parseFloat(r.value) - it.min) / span) * 100 : 0;
    r.style.setProperty("--fill", Math.min(100, Math.max(0, pct)).toFixed(1) + "%");
}

const RAD = 180 / Math.PI;

/** Fixed-width two-decimal metres, sign-padded so columns don't jitter. */
function fmt2(v) {
    const s = v.toFixed(2);
    return v < 0 ? s : " " + s;
}

function wrapDeg(d) {
    d %= 360;
    return d < 0 ? d + 360 : d;
}

function signDeg(d) {
    return (d >= 0 ? "+" : "") + d.toFixed(1) + "°";
}

function fmtNum(v, step) {
    if (step >= 1) return v.toFixed(0);
    if (step >= 0.01) return v.toFixed(2);
    if (step >= 0.001) return v.toFixed(3);
    return v.toFixed(4);
}

function fmtK(n) {
    if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(0) + "k";
    return String(n);
}
