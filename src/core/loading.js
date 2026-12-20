/**
 * Loading-screen driver.
 *
 * Staged boot: main.js calls phase() before each heavy step, with a plain
 * label and the fraction of the bar that step owns. The bar only ever moves
 * forward, and phase() yields to the browser so the screen repaints between
 * steps. The last label is remembered, so fail() can name the exact stage
 * that stopped, in plain words, plus the next steps worth trying.
 *
 * Round 2 polish, all inside this file:
 * - The stage line carries a percent, so a long stage still reads as moving.
 * - A stage that runs long earns a quiet note with a Low quality escape.
 * - fail() builds inside the styled nogpu shell from index.html and reuses
 *   its classes, so the failure screen keeps the desert look. The Low
 *   quality button sits first, filled, and takes focus.
 *
 * Element ids come from index.html: boot, boot-bar, boot-phase, nogpu, hint.
 * Lookups happen at call time, so this module stays safe whatever order the
 * page and the script settle in.
 */

let progress = 0;
let failed = false;
let finished = false;
let slowTimer = null;

// The first thing boot does, before any phase() call, is check for WebGPU.
// Naming it here means even that earliest failure gets a stage name.
let lastStage = "checking for WebGPU";

// A stage running past this long gets the slow note and the Low escape.
const SLOW_STAGE_MS = 18000;

const NEXT_STEPS = [
    "Open this page in Chrome or Edge on a desktop computer.",
    "Turn on hardware acceleration. Open the browser Settings, choose System, and switch on graphics acceleration. Restart the browser after changing it.",
    "Reload this page and try again.",
];

function el(id) {
    return document.getElementById(id);
}

/**
 * Small style block for the pieces this driver adds. Scoped class names keep
 * clear of the title screen styles in index.html, and every colour carries a
 * fallback so the failure screen still reads well on a bare page.
 */
function ensureStyle() {
    if (el("sw-loading-style")) return;
    const style = document.createElement("style");
    style.id = "sw-loading-style";
    style.textContent = [
        "#boot-bar { will-change: width; }",
        ".sw-phase-live { animation: sw-phase-pulse 2.2s ease-in-out infinite; }",
        "@keyframes sw-phase-pulse { 0%, 100% { opacity: 0.6; } 50% { opacity: 1; } }",
        ".sw-slow-note { margin-top: 1.1em; font-size: 12px; line-height: 1.7;",
        "  letter-spacing: 0.06em; color: var(--sand-dim, #d8c49c); }",
        ".sw-slow-note button { display: block; margin: 0.7em auto 0; padding: 9px 20px;",
        "  background: transparent; border: 1px solid var(--spice, #e8762c); border-radius: 2px;",
        "  color: var(--spice-bright, #ff9a3d); font: inherit; font-size: 11px;",
        "  letter-spacing: 0.2em; text-transform: uppercase; cursor: pointer; }",
        ".sw-slow-note button:hover { background: var(--spice, #e8762c); color: #1c1006; }",
        ".sw-fail-stage { margin-top: 0.9em; letter-spacing: 0.05em;",
        "  color: var(--sand, #ecdcba); }",
        ".sw-fail-actions { margin-top: 1.7em; display: flex; gap: 18px;",
        "  justify-content: center; align-items: center; flex-wrap: wrap; }",
        ".sw-fail-actions .low-button { margin-top: 0; font-size: 14px;",
        "  padding: 13px 30px 13px calc(30px + 0.22em); }",
        ".sw-reload-button { appearance: none; background: none; border: none;",
        "  border-bottom: 1px solid var(--line, rgba(236, 220, 186, 0.35));",
        "  padding: 4px 2px; color: inherit; font: inherit; font-size: 11px;",
        "  letter-spacing: 0.18em; text-transform: uppercase; cursor: pointer; }",
        ".sw-reload-button:hover { color: var(--sand, #ecdcba); }",
        ".sw-fail-note { margin-top: 0.9em; font-size: 12.5px; opacity: 0.88; }",
        ".sw-slow-note button:focus-visible, .sw-reload-button:focus-visible {",
        "  outline: 2px solid var(--spice-bright, #ff9a3d); outline-offset: 3px; }",
        "@media (prefers-reduced-motion: reduce) {",
        "  .sw-phase-live { animation: none; }",
        "}",
    ].join("\n");
    (document.head || document.documentElement).appendChild(style);
}

/** Saved quality pick, read safely. Storage can be blocked. */
function savedQuality() {
    try {
        return String(localStorage.getItem("sandworm-quality") || "").toLowerCase();
    } catch (e) {
        return "";
    }
}

/** Save Low quality and reload. The one obvious escape path. */
function useLowAndReload() {
    try { localStorage.setItem("sandworm-quality", "low"); } catch (e) { /* storage may be blocked */ }
    try { window.__SANDWORM_QUALITY = "low"; } catch (e) { /* read-only window in odd embeds */ }
    location.reload();
}

function clearSlowTimer() {
    if (slowTimer !== null) {
        clearTimeout(slowTimer);
        slowTimer = null;
    }
}

function hideSlowNote() {
    el("sw-slow-note")?.remove();
}

/**
 * Watchdog for a stage that runs long. The boot screen stays up either way,
 * and the note gives the player a clear Low quality path while they wait.
 */
function scheduleSlowNote() {
    clearSlowTimer();
    hideSlowNote();
    slowTimer = setTimeout(() => {
        slowTimer = null;
        if (failed || finished) return;
        const boot = el("boot");
        if (!boot || el("sw-slow-note")) return;
        ensureStyle();
        const note = document.createElement("div");
        note.id = "sw-slow-note";
        note.className = "sw-slow-note";
        note.setAttribute("role", "status");
        const text = document.createElement("div");
        text.textContent =
            "This stage is taking a while: " + lastStage +
            ". Give it a little longer, or switch to Low quality.";
        note.appendChild(text);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = "Use Low quality and reload";
        btn.addEventListener("click", useLowAndReload);
        note.appendChild(btn);
        const labelEl = el("boot-phase");
        if (labelEl && labelEl.parentNode) {
            labelEl.parentNode.insertBefore(note, labelEl.nextSibling);
        } else {
            boot.appendChild(note);
        }
    }, SLOW_STAGE_MS);
    // Node test harnesses should exit without waiting on the watchdog.
    if (slowTimer && typeof slowTimer.unref === "function") slowTimer.unref();
}

/** Yield to the compositor so the loading screen repaints. */
export function nextFrame() {
    return new Promise((resolve) => {
        let settled = false;
        const settle = () => {
            if (settled) return;
            settled = true;
            resolve();
        };
        requestAnimationFrame(() => requestAnimationFrame(settle));
        // A hidden tab pauses animation frames. The timer keeps boot moving
        // so the game is ready when the player comes back to the tab.
        setTimeout(settle, 120);
    });
}

/**
 * Start a named boot stage.
 * @param {string} label plain words shown under the bar, kept as given
 * @param {number} fraction target progress, 0..1
 */
export async function phase(label, fraction) {
    if (failed || finished) return;
    if (typeof label === "string" && label.trim()) {
        lastStage = label.trim();
    }
    const target = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : progress;
    progress = Math.max(progress, target);
    ensureStyle();
    const labelEl = el("boot-phase");
    if (labelEl) {
        labelEl.textContent = lastStage + " · " + Math.round(progress * 100) + "%";
        labelEl.classList.add("sw-phase-live");
        labelEl.setAttribute("aria-live", "polite");
    }
    const bar = el("boot-bar");
    if (bar) {
        bar.style.width = (progress * 100).toFixed(1) + "%";
        bar.setAttribute("role", "progressbar");
        bar.setAttribute("aria-valuemin", "0");
        bar.setAttribute("aria-valuemax", "100");
        bar.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
    }
    scheduleSlowNote();
    await nextFrame();
}

/** Boot finished: fade the boot screen out and show the hint for a while. */
export async function done() {
    if (failed || finished) return;
    finished = true;
    clearSlowTimer();
    hideSlowNote();
    const labelEl = el("boot-phase");
    if (labelEl) {
        labelEl.textContent = "the desert is ready · 100%";
        labelEl.classList.remove("sw-phase-live");
    }
    progress = 1;
    const bar = el("boot-bar");
    if (bar) {
        bar.style.width = "100%";
        bar.setAttribute("aria-valuenow", "100");
    }
    await nextFrame();
    // Let the bar visibly land before the fade starts.
    await new Promise((r) => setTimeout(r, 360));
    const root = el("boot");
    const hint = el("hint");
    root?.classList.add("gone");
    hint?.classList.add("show");
    setTimeout(() => {
        root?.remove();
        hint?.classList.remove("show");
    }, 6000);
}

/**
 * Boot stopped. Show the stage that failed and plain next steps.
 * Safe to call more than once, and safe when the nogpu element is missing:
 * a styled fallback panel gets built so the page is never blank.
 * The Low quality button comes first, filled and focused, ahead of the
 * longer steps. When Low is already saved, the button simply reloads.
 * @param {string} [message] plain headline from the caller
 */
export function fail(message) {
    failed = true;
    clearSlowTimer();
    hideSlowNote();
    ensureStyle();
    el("boot")?.remove();
    el("hint")?.classList.remove("show");

    let panel = el("nogpu");
    if (!panel) {
        panel = document.createElement("div");
        panel.id = "nogpu";
        panel.style.cssText =
            "position:fixed;inset:0;z-index:200;display:grid;place-items:center;" +
            "overflow-y:auto;padding:2rem;text-align:center;line-height:1.7;" +
            "color:#d8c49c;font-family:Georgia,'Times New Roman',serif;" +
            "background:radial-gradient(90% 62% at 50% 28%,rgba(232,118,44,0.16) 0%,rgba(232,118,44,0) 62%)," +
            "radial-gradient(125% 95% at 50% 42%,#2e1c0d 0%,#1a1007 55%,#120b06 100%);";
        (document.body || document.documentElement).appendChild(panel);
    }
    panel.classList.add("show");
    panel.setAttribute("role", "alert");

    const alreadyLow = savedQuality() === "low";
    const headline = clean(message) || "The game could not start.";

    const inner = document.createElement("div");
    inner.className = "nogpu-inner";
    inner.style.cssText = "width:min(560px,100%);margin:auto;text-align:center;";

    const eyebrow = document.createElement("div");
    eyebrow.className = "nogpu-eyebrow";
    eyebrow.textContent = "SANDWORM";
    inner.appendChild(eyebrow);

    const title = document.createElement("b");
    title.textContent = headline;
    inner.appendChild(title);

    const stage = document.createElement("div");
    stage.className = "sw-fail-stage";
    stage.textContent = "It stopped while " + lastStage + ".";
    inner.appendChild(stage);

    const actions = document.createElement("div");
    actions.className = "sw-fail-actions";

    const lowBtn = document.createElement("button");
    lowBtn.type = "button";
    // The selected class fills the button spice orange in index.html styles.
    lowBtn.className = "low-button selected";
    lowBtn.setAttribute("data-quality", "low");
    lowBtn.setAttribute("aria-pressed", "true");
    lowBtn.textContent = alreadyLow ? "Reload and try again" : "Use Low quality and reload";
    lowBtn.style.cssText =
        "appearance:none;border:1px solid #e8762c;border-radius:2px;" +
        "background:#e8762c;color:#1c1006;cursor:pointer;font:inherit;" +
        "letter-spacing:0.22em;text-transform:uppercase;";
    lowBtn.addEventListener("click", useLowAndReload);
    actions.appendChild(lowBtn);

    if (!alreadyLow) {
        const reloadBtn = document.createElement("button");
        reloadBtn.type = "button";
        reloadBtn.className = "sw-reload-button";
        reloadBtn.textContent = "Reload this page";
        reloadBtn.addEventListener("click", () => location.reload());
        actions.appendChild(reloadBtn);
    }
    inner.appendChild(actions);

    const note = document.createElement("p");
    note.className = "sw-fail-note";
    note.textContent = alreadyLow
        ? "Low quality is already saved on this computer. Reloading gives it another try."
        : "Low quality is the lightest setting. It gives slower computers the best chance to ride.";
    inner.appendChild(note);

    const intro = document.createElement("p");
    intro.textContent = "Still stuck? Try these steps, in order:";
    inner.appendChild(intro);

    const list = document.createElement("ol");
    list.style.cssText =
        "margin:1.2em auto 0;width:min(470px,100%);padding-left:1.4em;text-align:left;";
    for (const step of NEXT_STEPS) {
        const item = document.createElement("li");
        item.textContent = step;
        list.appendChild(item);
    }
    inner.appendChild(list);

    panel.replaceChildren(inner);

    // Land keyboard focus on the obvious next move.
    requestAnimationFrame(() => {
        try { lowBtn.focus({ preventScroll: true }); } catch (e) { /* focus is a bonus */ }
    });
}

/** Keep caller text plain and on style: no dash punctuation in UI words. */
function clean(message) {
    if (typeof message !== "string") return "";
    return message.replace(/\s*[\u2014\u2013]\s*/g, ". ").replace(/\s+/g, " ").trim();
}
