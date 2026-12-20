/**
 * Loading-screen driver.
 *
 * Staged boot: main.js calls phase() before each heavy step, with a plain
 * label and the fraction of the bar that step owns. The bar only ever moves
 * forward, and phase() yields to the browser so the screen repaints between
 * steps. The last label is remembered, so fail() can name the exact stage
 * that stopped, in plain words, plus the next steps worth trying.
 *
 * Element ids come from index.html: boot, boot-bar, boot-phase, nogpu, hint.
 * Lookups happen at call time, so this module stays safe whatever order the
 * page and the script settle in.
 */

let progress = 0;
let failed = false;
let finished = false;

// The first thing boot does, before any phase() call, is check for WebGPU.
// Naming it here means even that earliest failure gets a stage name.
let lastStage = "checking for WebGPU";

const NEXT_STEPS = [
    "Open this page in Chrome or Edge on a desktop computer.",
    "Turn on hardware acceleration in the browser settings, then restart the browser.",
    "Reload this page.",
    "Use the Low quality button below, which reloads the page for you.",
];

function el(id) {
    return document.getElementById(id);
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
        const labelEl = el("boot-phase");
        if (labelEl) labelEl.textContent = label;
    }
    const target = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : progress;
    progress = Math.max(progress, target);
    const bar = el("boot-bar");
    if (bar) {
        bar.style.width = (progress * 100).toFixed(1) + "%";
        bar.setAttribute("role", "progressbar");
        bar.setAttribute("aria-valuemin", "0");
        bar.setAttribute("aria-valuemax", "100");
        bar.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
    }
    await nextFrame();
}

/** Boot finished: fade the boot screen out and show the hint for a while. */
export async function done() {
    if (failed || finished) return;
    finished = true;
    const labelEl = el("boot-phase");
    if (labelEl) labelEl.textContent = "ready";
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
 * a plain fallback box gets built so the page is never blank.
 * @param {string} [message] plain headline from the caller
 */
export function fail(message) {
    failed = true;
    el("boot")?.remove();
    el("hint")?.classList.remove("show");

    let panel = el("nogpu");
    if (!panel) {
        panel = document.createElement("div");
        panel.id = "nogpu";
        panel.style.cssText =
            "position:fixed;inset:0;z-index:200;display:grid;place-items:center;" +
            "padding:2rem;text-align:center;line-height:1.7;";
        document.body.appendChild(panel);
    }
    panel.classList.add("show");
    panel.setAttribute("role", "alert");

    const headline = clean(message) || "The game could not start.";

    const wrap = document.createElement("div");

    const title = document.createElement("b");
    title.textContent = headline;
    wrap.appendChild(title);

    const stage = document.createElement("div");
    stage.textContent = "It stopped at this stage: " + lastStage + ".";
    wrap.appendChild(stage);

    const intro = document.createElement("div");
    intro.textContent = "Try these steps, in order:";
    intro.style.marginTop = "1em";
    wrap.appendChild(intro);

    const list = document.createElement("ol");
    list.style.cssText =
        "margin:0.5em auto 0;padding-left:1.4em;max-width:34em;text-align:left;";
    for (const step of NEXT_STEPS) {
        const item = document.createElement("li");
        item.textContent = step;
        list.appendChild(item);
    }
    wrap.appendChild(list);

    const lowBtn = document.createElement("button");
    lowBtn.textContent = "Use Low quality and reload";
    lowBtn.style.cssText =
        "margin-top:1.6em;padding:0.7em 1.6em;background:transparent;" +
        "border:1px solid rgba(232,118,44,0.8);color:#f2e3c2;cursor:pointer;" +
        "font:inherit;letter-spacing:0.14em;text-transform:uppercase;font-size:12px;";
    lowBtn.addEventListener("click", () => {
        try { localStorage.setItem("sandworm-quality", "low"); } catch (e) { /* storage may be blocked */ }
        location.reload();
    });
    wrap.appendChild(lowBtn);

    panel.replaceChildren(wrap);
}

/** Keep caller text plain and on style: no dash punctuation in UI words. */
function clean(message) {
    if (typeof message !== "string") return "";
    return message.replace(/\s*[\u2014\u2013]\s*/g, ". ").replace(/\s+/g, " ").trim();
}
