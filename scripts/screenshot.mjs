#!/usr/bin/env node
/**
 * SANDWORM screenshot gates. Employee 27.
 *
 * Repeatable player POV captures with headless Chrome over the Chrome
 * DevTools Protocol. Plain Node only. No Playwright. Node 22 plus ships a
 * global WebSocket client, which carries CDP.
 *
 * Usage:
 *   npm run build
 *   node scripts/screenshot.mjs --dry-run
 *   node scripts/screenshot.mjs
 *   node scripts/screenshot.mjs --port 4174 --ride-ms 8000 --boost-ms 8000 --boot-ms 90000
 *   node scripts/screenshot.mjs --help
 *
 * The harness serves dist itself with vite preview on the chosen port
 * (default 4174, so a CEO preview on 4173 stays untouched). If something
 * already serves 200 on that port it reuses it and leaves it running.
 * Transport auto: Chrome first tries the preview URL. The Muse VM
 * Chromium blocks loopback navigation with
 * ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS, so on that error the
 * harness switches to CDP Fetch interception and serves the same dist
 * files on the preview origin, a secure context for WebGPU.
 * Force a route with --transport http or --transport intercept.
 * Set SHOT_BASE=http://127.0.0.1:4174 to point at a server you manage.
 * Set CHROME=/path/to/chrome to override the browser binary.
 *
 * Gates captured into screenshots/:
 *   27-gate-title.png    boot and title screen, first paint
 *   27-gate-ride.png     ?shot=1 auto ride POV after several seconds
 *   27-gate-ability.png  Digit1 ability fired during the ride
 *   27-gate-breach.png   Space breach, mid arc
 *   27-gate-boost.png    ?shot=boost auto ride with sprint held by the game
 *   27-gate-fallback.png nogpu screen, only when WebGPU fails to start
 *
 * The boost gate reloads the page with ?shot=boost. The game reads the
 * shot param once at boot in src/main.js, so a reload is required.
 * Console messages, page exceptions and the WebGPU adapter probe print as
 * JSON at the end. Exit code 0 means ride and boost gates were reached.
 * Exit code 1 means title or fallback was captured and a ride gate was
 * missed. Exit code 2 means the harness itself failed. --dry-run checks
 * Node, Chrome, dist and preview assumptions, then exits before launch.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants, existsSync, readFileSync, readdirSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
function arg(name, fallback) {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const PORT = Number(arg("--port", process.env.SHOT_PORT || "4174"));
const BASE = (process.env.SHOT_BASE || `http://127.0.0.1:${PORT}`).replace(/\/$/, "");
const OUT = resolve(ROOT, arg("--out", "screenshots"));
const PREFIX = arg("--prefix", "27");
const RIDE_MS = Number(arg("--ride-ms", "8000"));
const BOOST_MS = Number(arg("--boost-ms", "8000"));
const BOOT_MS = Number(arg("--boot-ms", "90000"));
const CHROME = process.env.CHROME || "/opt/meta-chromium/chrome";
const TRANSPORT = arg("--transport", process.env.SHOT_TRANSPORT || "auto");
// Intercept on the preview origin itself. Requests pause in CDP before
// the local network block, and 127.0.0.1 is a secure context.
const INTERCEPT_ORIGIN = BASE;
const WIDTH = 1600;
const HEIGHT = 900;

const CHROME_FLAGS = [
    "--headless=new",
    "--no-sandbox",
    "--enable-unsafe-webgpu",
    "--use-angle=swiftshader-webgl",
    "--enable-features=Vulkan,AllowSwiftShaderFallback",
    // Tried and dropped: --use-angle=vulkan and --disable-vulkan-surface.
    // With them requestAdapter returned null on this VM. SwiftShader
    // Vulkan below is the set that yields an adapter here.
    "--enable-unsafe-swiftshader",
    "--ozone-platform=headless",
    "--in-process-gpu",
    "--disable-gpu-sandbox",
    "--use-vulkan=swiftshader",
    "--allow-file-access-from-files",
    "--hide-scrollbars",
    "--mute-audio",
    "--no-proxy-server",
    `--window-size=${WIDTH},${HEIGHT}`,
    "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=0",
];

// The Muse VM Chromium refuses to start without its WebGL domain policy:
// "Hatch WebGL domain policy is required for browser startup", exit code 13.
// When the measured image policy file exists, pass it with its sha256.
// Stock Chrome on a desktop has no such file and needs no such flags.
const POLICY_PATH = "/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt";
try {
    const policy = readFileSync(POLICY_PATH);
    CHROME_FLAGS.push(
        `--hatch-webgl-allowed-domains-file=${POLICY_PATH}`,
        `--hatch-webgl-allowed-domains-sha256=${createHash("sha256").update(policy).digest("hex")}`
    );
} catch { /* no policy on this machine, plain Chrome launch */ }

// Flag sweeps for adapter hunting: SHOT_DROP_FLAGS=a,b drops flags
// containing those strings, SHOT_CHROME_FLAGS="--x --y" appends flags.
if (process.env.SHOT_DROP_FLAGS) {
    const drops = process.env.SHOT_DROP_FLAGS.split(",");
    for (let i = CHROME_FLAGS.length - 1; i >= 0; i--) {
        if (drops.some((d) => CHROME_FLAGS[i].includes(d))) CHROME_FLAGS.splice(i, 1);
    }
}
if (process.env.SHOT_CHROME_FLAGS) {
    CHROME_FLAGS.push(...process.env.SHOT_CHROME_FLAGS.split(/\s+/).filter(Boolean));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function killGroup(child) {
    try { process.kill(-child.pid, "SIGTERM"); }
    catch { try { child.kill("SIGTERM"); } catch { /* already gone */ } }
}
const log = (...a) => console.log("[shot]", ...a);

const HELP = `SANDWORM screenshot gates
  node scripts/screenshot.mjs [--port 4174] [--ride-ms 8000]
      [--boost-ms 8000] [--boot-ms 90000] [--prefix 27]
      [--out screenshots] [--transport auto|http|intercept|file]
  node scripts/screenshot.mjs --dry-run   preflight only, no launch
Env: CHROME, SHOT_BASE, SHOT_PORT, SHOT_TRANSPORT,
     SHOT_DROP_FLAGS, SHOT_CHROME_FLAGS
Gates: title, ride (?shot=1), ability, breach, boost (?shot=boost),
       fallback and gpu evidence when WebGPU fails to start.
Exit: 0 ride and boost reached, 1 a ride gate missed, 2 harness error.`;

/** Preflight for gate day. Catches stale dist and parallel build mess. */
function preflight() {
    const checks = [];
    const add = (name, ok, detail) => checks.push({ name, ok, detail });
    add("node", typeof WebSocket === "function" && typeof fetch === "function",
        `${process.version}, WebSocket ${typeof WebSocket}, fetch ${typeof fetch}`);
    let chromeOk = false;
    try { accessSync(CHROME, constants.X_OK); chromeOk = true; } catch { /* reported below */ }
    add("chrome", chromeOk, CHROME + (chromeOk ? "" : " missing or not executable, set CHROME=/path/to/chrome"));
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    add("preview script", pkg.scripts?.preview === "vite preview",
        `package.json preview = ${pkg.scripts?.preview || "missing"}`);
    add("vite bin", existsSync(join(ROOT, "node_modules", ".bin", "vite")),
        "node_modules/.bin/vite, run npm install when missing");
    const needsDist = !(TRANSPORT === "http" && process.env.SHOT_BASE);
    const distIndex = join(ROOT, "dist", "index.html");
    add("dist", !needsDist || existsSync(distIndex),
        needsDist ? distIndex + (existsSync(distIndex) ? "" : " missing, run one clean npm run build first")
                  : "skipped, SHOT_BASE with --transport http serves the game");
    let indexChunks = [];
    try {
        indexChunks = readdirSync(join(ROOT, "dist", "assets"))
            .filter((f) => /^index-[^/]+\.js$/.test(f));
    } catch { /* dist check above already reports the gap */ }
    add("single index chunk", !needsDist || indexChunks.length === 1,
        !needsDist ? "skipped, remote SHOT_BASE"
            : indexChunks.length === 1 ? indexChunks[0]
            : `${indexChunks.length} index chunks in dist/assets (${indexChunks.join(", ") || "none"}). Parallel builds pollute dist. CEO gate: remove dist, run one build, rerun.`);
    for (const [name, value] of [["port", PORT], ["ride-ms", RIDE_MS], ["boost-ms", BOOST_MS], ["boot-ms", BOOT_MS]]) {
        add(name, Number.isFinite(value) && value > 0, String(value));
    }
    add("transport", ["auto", "http", "intercept", "file"].includes(TRANSPORT), TRANSPORT);
    return checks;
}
if (args.includes("--help") || args.includes("-h")) {
    console.log(HELP);
    process.exit(0);
}
if (args.includes("--dry-run")) {
    const checks = preflight();
    console.log(JSON.stringify({
        dryRun: true, base: BASE, chrome: CHROME, out: OUT, prefix: PREFIX,
        rideMs: RIDE_MS, boostMs: BOOST_MS, bootMs: BOOT_MS,
        transport: TRANSPORT, viewport: [WIDTH, HEIGHT], checks,
    }, null, 2));
    process.exit(checks.every((c) => c.ok) ? 0 : 2);
}

async function httpStatus(url) {
    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
        return res.status;
    } catch {
        return 0;
    }
}

/** A 200 alone proves little. The page must carry the game markers. */
async function httpProbe(url) {
    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
        const body = await res.text();
        return {
            status: res.status,
            isSandworm: body.includes("SANDWORM") && /id=["']boot["']/.test(body),
        };
    } catch {
        return { status: 0, isSandworm: false };
    }
}

async function startPreview() {
    if (process.env.SHOT_BASE) {
        const probe = await httpProbe(BASE + "/");
        if (probe.status !== 200 || !probe.isSandworm) {
            throw new Error(`SHOT_BASE ${BASE} probe failed: status ${probe.status}, sandworm markers ${probe.isSandworm}. Check the URL serves this game.`);
        }
        log("using SHOT_BASE", BASE);
        return null;
    }
    const existing = await httpProbe(BASE + "/");
    if (existing.status === 200 && existing.isSandworm) {
        log("reusing SANDWORM server already on", BASE);
        return null;
    }
    if (existing.status !== 0) {
        throw new Error(`Port ${PORT} already answers HTTP ${existing.status} with other content. Pick a free port, example --port 4175.`);
    }
    const child = spawn(
        "npm",
        ["run", "preview", "--", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
        // Detached so the whole group (npm plus vite) dies together.
        // Killing npm alone leaks the vite child on the port.
        { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], detached: true }
    );
    let tail = "";
    child.stdout.on("data", (d) => { tail = (tail + d).slice(-2000); });
    child.stderr.on("data", (d) => { tail = (tail + d).slice(-2000); });
    for (let i = 0; i < 100; i++) {
        const probe = await httpProbe(BASE + "/");
        if (probe.status === 200 && probe.isSandworm) {
            log("preview serving SANDWORM 200 on", BASE);
            return child;
        }
        if (child.exitCode !== null) break;
        await sleep(300);
    }
    killGroup(child);
    throw new Error("vite preview never served 200 on " + BASE + "\n" + tail);
}

function startChrome(profileDir) {
    return new Promise((resolvePromise, reject) => {
        const child = spawn(CHROME, [...CHROME_FLAGS, `--user-data-dir=${profileDir}`, "about:blank"], {
            stdio: ["ignore", "pipe", "pipe"],
        });
        let stderr = "";
        const timer = setTimeout(() => {
            reject(new Error("Chrome DevTools endpoint never appeared. stderr tail:\n" + stderr.slice(-3000)));
        }, 30000);
        child.stderr.on("data", (d) => {
            stderr += d;
            const m = stderr.match(/DevTools listening on (ws:\/\/\S+)/);
            if (m) {
                clearTimeout(timer);
                resolvePromise({ child, wsUrl: m[1], stderr: () => stderr });
            }
        });
        child.on("error", (err) => { clearTimeout(timer); reject(err); });
        child.on("exit", (code) => {
            clearTimeout(timer);
            reject(new Error(`Chrome exited early with code ${code}. stderr tail:\n` + stderr.slice(-3000)));
        });
    });
}

/** Minimal CDP client over the browser websocket, flattened sessions. */
class Cdp {
    constructor(wsUrl) {
        this.wsUrl = wsUrl;
        this.id = 0;
        this.pending = new Map();
        this.listeners = new Map();
    }
    connect() {
        return new Promise((resolvePromise, reject) => {
            this.ws = new WebSocket(this.wsUrl);
            this.ws.addEventListener("open", resolvePromise, { once: true });
            this.ws.addEventListener("error", reject, { once: true });
            this.ws.addEventListener("message", (ev) => {
                const msg = JSON.parse(ev.data);
                if (msg.id && this.pending.has(msg.id)) {
                    const { resolve: ok, reject: bad } = this.pending.get(msg.id);
                    this.pending.delete(msg.id);
                    if (msg.error) bad(new Error(msg.error.message + " " + JSON.stringify(msg.error.data || "")));
                    else ok(msg.result);
                } else if (msg.method) {
                    for (const fn of this.listeners.get(msg.method) || []) fn(msg.params, msg.sessionId);
                }
            });
        });
    }
    on(method, fn) {
        if (!this.listeners.has(method)) this.listeners.set(method, []);
        this.listeners.get(method).push(fn);
    }
    send(method, params = {}, sessionId) {
        const id = ++this.id;
        const payload = { id, method, params };
        if (sessionId) payload.sessionId = sessionId;
        return new Promise((resolvePromise, reject) => {
            this.pending.set(id, { resolve: resolvePromise, reject });
            this.ws.send(JSON.stringify(payload));
            setTimeout(() => {
                if (this.pending.delete(id)) reject(new Error("CDP timeout on " + method));
            }, 60000);
        });
    }
    close() { try { this.ws.close(); } catch { /* already closed */ } }
}

const STATE_EXPR = `(() => {
    const vis = (id) => {
        const el = document.getElementById(id);
        if (!el) return null;
        const s = getComputedStyle(el);
        return { display: s.display, opacity: s.opacity, text: (el.innerText || "").slice(0, 400) };
    };
    const sw = window.SANDWORM;
    return {
        href: location.href,
        title: document.title,
        hasSandworm: !!sw,
        boot: vis("boot"),
        bootPhase: document.getElementById("boot-phase")?.textContent || null,
        nogpu: vis("nogpu"),
        hint: vis("hint"),
        canvas: (() => { const c = document.getElementById("view"); return c ? [c.width, c.height] : null; })(),
        character: sw?.character ? {
            x: +sw.character.position.x.toFixed(1),
            y: +sw.character.position.y.toFixed(1),
            z: +sw.character.position.z.toFixed(1),
            speed: +sw.character.speed.toFixed(2),
            speedKmh: +(sw.character.speed * 3.6).toFixed(1),
            airborne: !!sw.character.airborne,
            breach01: +(sw.character.breach01 || 0).toFixed(3),
            boost01: +(sw.character.boost01 || 0).toFixed(3),
        } : null,
        spice: sw?.objectives?.spice ?? null,
        perf: sw?.perfStats ? { gpuMs: sw.perfStats.gpuMs, triangles: sw.perfStats.triangles } : null,
    };
})()`;

const ADAPTER_EXPR = `(async () => {
    if (!navigator.gpu) return { ok: false, error: "navigator.gpu is undefined", secureContext: window.isSecureContext };
    const variants = [
        ["default", undefined],
        ["high-performance", { powerPreference: "high-performance" }],
        ["low-power", { powerPreference: "low-power" }],
        ["forceFallbackAdapter", { forceFallbackAdapter: true }],
    ];
    const results = {};
    let first = null;
    for (const [name, opts] of variants) {
        try {
            const adapter = await navigator.gpu.requestAdapter(opts);
            results[name] = adapter ? "adapter" : "null";
            if (adapter && !first) first = adapter;
        } catch (err) {
            results[name] = "error: " + String(err && err.message || err);
        }
    }
    if (!first) return { ok: false, error: "navigator.gpu.requestAdapter returned null for every variant", variants: results, secureContext: window.isSecureContext };
    let info = null;
    try { info = first.info ? { ...first.info } : await first.requestAdapterInfo?.(); } catch (e) { info = { infoError: String(e) }; }
    return {
        ok: true,
        variants: results,
        info,
        isFallbackAdapter: !!first.isFallbackAdapter,
        features: [...first.features].slice(0, 40),
        maxTextureDimension2D: first.limits?.maxTextureDimension2D ?? null,
        secureContext: window.isSecureContext,
    };
})()`;

async function main() {
    await mkdir(OUT, { recursive: true });
    const summary = {
        base: BASE, chrome: CHROME, flags: CHROME_FLAGS,
        viewport: [WIDTH, HEIGHT], shots: [], console: [], exceptions: [],
        adapter: null, states: {}, rideGateReached: false,
        boostGateReached: false, preflight: preflight(),
    };
    const failed = summary.preflight.filter((c) => !c.ok);
    if (failed.length) {
        throw new Error("preflight failed: " + failed.map((c) => `${c.name}: ${c.detail}`).join("; "));
    }
    let preview = null;
    let chrome = null;
    let profileDir = null;
    try {
        preview = await startPreview();
        summary.previewStatus = await httpStatus(BASE + "/");
        profileDir = await mkdtemp(join(tmpdir(), "sandworm-chrome-"));
        chrome = await startChrome(profileDir);
        log("chrome devtools", chrome.wsUrl);
        const cdp = new Cdp(chrome.wsUrl);
        await cdp.connect();
        summary.browser = await cdp.send("Browser.getVersion").catch((e) => ({ error: String(e) }));

        const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
        const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
        const S = (method, params) => cdp.send(method, params, sessionId);

        cdp.on("Runtime.consoleAPICalled", (p) => {
            const text = (p.args || []).map((a) => a.value ?? a.description ?? a.type).join(" ");
            summary.console.push({ type: p.type, text: String(text).slice(0, 1000) });
            if (p.type === "error" || p.type === "warning") log("console." + p.type, String(text).slice(0, 300));
        });
        cdp.on("Runtime.exceptionThrown", (p) => {
            const d = p.exceptionDetails || {};
            const text = d.exception?.description || d.text || "unknown exception";
            summary.exceptions.push(String(text).slice(0, 1000));
            log("exception", String(text).slice(0, 300));
        });
        cdp.on("Log.entryAdded", (p) => {
            if (p.entry.level === "error" || p.entry.level === "warning") {
                summary.console.push({ type: "log." + p.entry.level, text: String(p.entry.text).slice(0, 1000), url: p.entry.url || null });
            }
        });

        await S("Page.enable");
        await S("Runtime.enable");
        await S("Log.enable");
        await S("Emulation.setDeviceMetricsOverride", {
            width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false,
        });

        const evaluate = async (expression) => {
            const res = await S("Runtime.evaluate", {
                expression, returnByValue: true, awaitPromise: true,
            });
            if (res.exceptionDetails) {
                throw new Error("evaluate failed: " + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
            }
            return res.result.value;
        };
        const shot = async (name) => {
            const res = await S("Page.captureScreenshot", { format: "png", fromSurface: true });
            const file = join(OUT, `${PREFIX}-gate-${name}.png`);
            await writeFile(file, Buffer.from(res.data, "base64"));
            summary.shots.push(file);
            log("saved", file);
            return file;
        };
        const state = async (label) => {
            const st = await evaluate(STATE_EXPR).catch((e) => ({ error: String(e) }));
            summary.states[label] = st;
            log(label, JSON.stringify(st).slice(0, 500));
            return st;
        };
        const waitFor = async (label, predicate, timeoutMs) => {
            const start = Date.now();
            let last = null;
            let lastPhase = "";
            while (Date.now() - start < timeoutMs) {
                last = await evaluate(STATE_EXPR).catch(() => null);
                const phase = last ? `${last.bootPhase}|${last.hasSandworm}` : "no state";
                if (phase !== lastPhase) { log(label, phase); lastPhase = phase; }
                if (last && predicate(last)) return last;
                await sleep(1000);
            }
            log("wait timed out:", label);
            return last;
        };
        const key = async (type, code, keyName, vk) => {
            await S("Input.dispatchKeyEvent", {
                type, code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk,
            });
        };

        // Intercept transport: serve dist files over CDP Fetch on a secure
        // synthetic origin. Used when Chrome blocks loopback navigation.
        const MIME = {
            ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
            ".json": "application/json", ".map": "application/json",
            ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
            ".webp": "image/webp", ".avif": "image/avif", ".svg": "image/svg+xml",
            ".ico": "image/x-icon", ".wasm": "application/wasm",
            ".woff": "font/woff", ".woff2": "font/woff2",
            ".glb": "model/gltf-binary", ".txt": "text/plain",
        };
        let interceptOn = false;
        // Hold the main bundle until the title shot is taken. On a fast
        // adapter failure the boot screen is replaced within a second,
        // so an unheld capture races the fallback screen.
        let releaseBundle;
        const bundleHold = new Promise((r) => { releaseBundle = r; });
        const enableIntercept = async () => {
            if (interceptOn) return;
            interceptOn = true;
            cdp.on("Fetch.requestPaused", (p) => {
                (async () => {
                    try {
                        const url = new URL(p.request.url);
                        let rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
                        const distPrefix = resolve(ROOT, "dist").slice(1) + "/";
                        if (rel.startsWith(distPrefix)) rel = rel.slice(distPrefix.length);
                        if (rel === "" || rel.endsWith("/")) rel += "index.html";
                        // Hold every JS asset. Chunk names can change in a
                        // shader pass, and the title screen needs HTML and
                        // CSS only. Release happens right after the shot.
                        if (/^assets\/[^/]+\.js$/.test(rel)) await bundleHold;
                        const file = resolve(ROOT, "dist", rel);
                        if (!file.startsWith(resolve(ROOT, "dist") + sep)) throw new Error("path escape");
                        const body = await readFile(file);
                        const ext = file.slice(file.lastIndexOf("."));
                        await S("Fetch.fulfillRequest", {
                            requestId: p.requestId, responseCode: 200,
                            responseHeaders: [{ name: "Content-Type", value: MIME[ext] || "application/octet-stream" }],
                            body: body.toString("base64"),
                        });
                    } catch {
                        await S("Fetch.fulfillRequest", {
                            requestId: p.requestId, responseCode: 404,
                            responseHeaders: [{ name: "Content-Type", value: "text/plain" }],
                            body: Buffer.from("not found").toString("base64"),
                        }).catch(() => {});
                    }
                })();
            });
            await S("Fetch.enable", {
                patterns: [
                    { urlPattern: INTERCEPT_ORIGIN + "/*", requestStage: "Request" },
                    { urlPattern: "file:///*", requestStage: "Request" },
                ],
            });
            log("intercept transport on", INTERCEPT_ORIGIN);
        };

        // Gate: title and boot. Capture at first paint, while boot is up.
        let pageOrigin = BASE;
        summary.transport = "http";
        if (TRANSPORT === "intercept") {
            await enableIntercept();
            pageOrigin = INTERCEPT_ORIGIN;
            summary.transport = "intercept";
        }
        const startUrl = TRANSPORT === "file"
            ? "file://" + resolve(ROOT, "dist", "index.html")
            : pageOrigin + "/";
        if (TRANSPORT === "file") {
            await enableIntercept();
            pageOrigin = "file://" + resolve(ROOT, "dist");
            summary.transport = "file intercept";
        }
        await S("Page.navigate", { url: startUrl });
        const waitWordmark = async (tries) => {
            for (let i = 0; i < tries; i++) {
                const ready = await evaluate(
                    `!!document.querySelector(".wordmark") && getComputedStyle(document.getElementById("boot")).opacity !== "0"`
                ).catch(() => false);
                if (ready) return true;
                await sleep(100);
            }
            return false;
        };
        let titleReady = await waitWordmark(50);
        if (!titleReady && TRANSPORT === "auto") {
            const href = await evaluate("location.href").catch(() => "");
            log("preview navigation landed on", href, "switching to intercept");
            summary.httpNavigation = href;
            await enableIntercept();
            pageOrigin = INTERCEPT_ORIGIN;
            summary.transport = "intercept after http block";
            await S("Page.navigate", { url: pageOrigin + "/" });
            titleReady = await waitWordmark(100);
        }
        summary.titleReady = titleReady;
        // Let the boot fade-in finish so the shot judges the settled UI.
        await sleep(2200);
        await shot("title");
        releaseBundle();
        await state("title");
        // Adapter probe on the game origin. navigator.gpu is undefined on
        // about:blank, so probing there proves nothing.
        summary.adapter = await evaluate(ADAPTER_EXPR).catch((e) => ({ ok: false, error: String(e) }));
        log("adapter", JSON.stringify(summary.adapter).slice(0, 600));

        const booted = await waitFor(
            "boot-wait",
            (st) => st.hasSandworm || (st.nogpu && st.nogpu.display !== "none" && Number(st.nogpu.opacity) > 0),
            BOOT_MS
        );
        summary.states.booted = booted;

        if (!booted?.hasSandworm) {
            await shot("fallback");
            await state("fallback");
            // Adapter evidence: chrome://gpu names the exact GPU status.
            try {
                await S("Page.navigate", { url: "chrome://gpu" });
                await sleep(2500);
                summary.gpuPage = await evaluate(
                    "document.body ? document.body.innerText.slice(0, 6000) : ''"
                ).catch((e) => String(e));
                log("gpu page", String(summary.gpuPage).slice(0, 800).replace(/\n+/g, " | "));
                await shot("gpu");
            } catch (e) {
                summary.gpuPage = "chrome://gpu capture failed: " + String(e);
            }
            log("ride gate not reached. Adapter and fallback evidence captured.");
        } else {
            // Gate: ride POV. ?shot=1 holds W for us, true player camera.
            await S("Page.navigate", { url: pageOrigin + "/?shot=1" });
            const riding = await waitFor("ride-wait", (st) => st.hasSandworm, BOOT_MS);
            if (!riding?.hasSandworm) {
                await shot("fallback");
            } else {
                summary.rideGateReached = true;
                log(`auto riding for ${RIDE_MS}ms`);
                await sleep(RIDE_MS);
                await state("ride");
                await shot("ride");

                // Gate: ability. Digit1 is Sand Sweep.
                await key("keyDown", "Digit1", "1", 49);
                await key("keyUp", "Digit1", "1", 49);
                await sleep(900);
                await state("ability");
                await shot("ability");

                // Gate: breach. Space, capture mid arc.
                await key("keyDown", "Space", " ", 32);
                await sleep(700);
                await state("breach");
                await shot("breach");
                await key("keyUp", "Space", " ", 32);
                await sleep(1500);
                await state("after-breach");

                // Gate: boost. ?shot=boost holds moveZ and sprint in the
                // game loop. A reload applies the param, since main.js
                // reads it once at boot. Compare speed and boost01 in
                // the boost state against the ride state.
                await S("Page.navigate", { url: pageOrigin + "/?shot=boost" });
                const boosting = await waitFor("boost-wait", (st) => st.hasSandworm, BOOT_MS);
                if (!boosting?.hasSandworm) {
                    await shot("boost-fallback");
                    await state("boost-fallback");
                } else {
                    summary.boostGateReached = true;
                    log(`auto boosting for ${BOOST_MS}ms`);
                    await sleep(BOOST_MS);
                    await state("boost");
                    await shot("boost");
                }
            }
        }
        cdp.close();
    } finally {
        if (chrome) chrome.child.kill("SIGTERM");
        if (preview) killGroup(preview);
        if (profileDir) await rm(profileDir, { recursive: true, force: true }).catch(() => {});
    }
    console.log(JSON.stringify(summary, null, 2));
    process.exit(summary.rideGateReached && summary.boostGateReached ? 0 : 1);
}

main().catch((err) => {
    console.error("[shot] fatal:", err && err.stack || err);
    process.exit(2);
});
