/**
 * Debug readout panel. Built for the black scene hunt, Dec 20 2026.
 *
 * Anthony screenshot the game and the HUD was fine while the 3D scene was
 * black. This panel puts the numbers that matter on screen so one
 * screenshot from his machine tells us where the frame dies: fps, camera
 * and rider position, ground height under the rider, sun elevation,
 * exposure, adapter name, and the last console or shader error seen.
 *
 * Toggle buttons switch whole systems off and on, one at a time: post
 * chain effects, sky mesh, terrain mesh, worm, props and objectives,
 * deformation depth. F2 shows and hides the panel. ?debug=1 or ?safe=1
 * shows it from boot.
 *
 * No em dashes in any text here. Short plain words.
 */

const TOGGLES = [
    ["post", "Post effects"],
    ["sky", "Sky"],
    ["terrain", "Terrain"],
    ["worm", "Worm"],
    ["props", "Props and spice"],
    ["deform", "Trench deform"],
];

export class DebugPanel {
    /**
     * @param {(name: string, on: boolean) => void} onToggle
     * @param {boolean} startVisible
     */
    constructor(onToggle, startVisible) {
        this.onToggle = onToggle;
        this.state = { post: true, sky: true, terrain: true, worm: true, props: true, deform: true };
        this.lastError = "none";
        this.adapter = "unknown";
        this._acc = 0;
        this._frames = 0;
        this.fps = 0;

        const root = document.createElement("div");
        root.id = "debug-panel";
        root.style.cssText = [
            "position:fixed", "left:12px", "top:110px", "z-index:60",
            "background:rgba(10,6,3,0.88)", "color:#f3e2c2",
            "border:1px solid rgba(255,150,60,0.55)", "padding:10px 12px",
            "font:12px/1.55 ui-monospace,Menlo,Consolas,monospace",
            "max-width:340px", "pointer-events:auto",
        ].join(";");
        root.style.display = startVisible ? "block" : "none";
        this.root = root;

        const title = document.createElement("div");
        title.textContent = "DEBUG  F2 hide";
        title.style.cssText = "letter-spacing:0.18em;color:#ffb066;margin-bottom:6px";
        root.appendChild(title);

        this.body = document.createElement("div");
        this.body.style.whiteSpace = "pre-wrap";
        this.body.style.wordBreak = "break-word";
        root.appendChild(this.body);

        const row = document.createElement("div");
        row.style.cssText = "margin-top:8px;display:flex;flex-wrap:wrap;gap:5px";
        this.buttons = {};
        for (const [name, label] of TOGGLES) {
            const b = document.createElement("button");
            b.textContent = label + ": on";
            b.style.cssText = [
                "background:#2a1808", "color:#f3e2c2",
                "border:1px solid rgba(255,150,60,0.6)",
                "padding:3px 7px", "font:11px ui-monospace,monospace",
                "cursor:pointer",
            ].join(";");
            b.addEventListener("click", (e) => {
                e.stopPropagation();
                this.setToggle(name, !this.state[name]);
            });
            this.buttons[name] = b;
            row.appendChild(b);
        }
        root.appendChild(row);
        document.body.appendChild(root);

        window.addEventListener("keydown", (e) => {
            if (e.code === "F2") {
                e.preventDefault();
                root.style.display = root.style.display === "none" ? "block" : "none";
            }
        });

        // Capture the last error of any kind, shader compile included.
        window.addEventListener("error", (e) => {
            this.lastError = String(e.message || e.error || "error").slice(0, 220);
        });
        window.addEventListener("unhandledrejection", (e) => {
            this.lastError = String((e.reason && e.reason.message) || e.reason).slice(0, 220);
        });
        const origError = console.error.bind(console);
        console.error = (...args) => {
            try {
                this.lastError = args.map((a) => String((a && a.message) || a)).join(" ").slice(0, 220);
            } catch { /* keep original behaviour */ }
            origError(...args);
        };

        if (navigator.gpu && navigator.gpu.requestAdapter) {
            navigator.gpu.requestAdapter().then((adapter) => {
                if (!adapter) { this.adapter = "null adapter"; return; }
                const info = adapter.info || {};
                this.adapter = [info.vendor, info.architecture, info.device, info.description]
                    .filter(Boolean).join(" ") || "adapter ok, no info";
            }).catch((err) => { this.adapter = "adapter error " + String(err).slice(0, 80); });
        }
    }

    setToggle(name, on) {
        this.state[name] = on;
        const label = TOGGLES.find((t) => t[0] === name)[1];
        this.buttons[name].textContent = label + ": " + (on ? "on" : "OFF");
        this.buttons[name].style.background = on ? "#2a1808" : "#5a1408";
        this.onToggle(name, on);
    }

    /**
     * @param {number} dt seconds
     * @param {object} s snapshot from main.js
     */
    update(dt, s) {
        this._acc += dt;
        this._frames++;
        if (this._acc >= 0.5) {
            this.fps = Math.round(this._frames / this._acc);
            this._acc = 0;
            this._frames = 0;
        }
        if (this.root.style.display === "none") return;
        const f = (v) => (typeof v === "number" && isFinite(v) ? v.toFixed(1) : String(v));
        this.body.textContent = [
            "fps " + this.fps + "  speed " + f(s.speedKmh) + " km/h",
            "cam " + f(s.camX) + ", " + f(s.camY) + ", " + f(s.camZ),
            "rider " + f(s.riderX) + ", " + f(s.riderY) + ", " + f(s.riderZ),
            "groundY " + f(s.groundY) + "  camAboveGround " + f(s.camY - s.groundY),
            "sunElev " + f(s.sunElevation) + "  sunInt " + f(s.sunIntensity),
            "exposure " + s.exposure + "  tonemap " + s.tonemap,
            "preset " + s.preset + "  safe " + (s.safe ? "YES" : "no"),
            "adapter " + this.adapter,
            "lastError " + this.lastError,
        ].join("\n");
    }
}
