/**
 * Automated QA Gate for SANDWORM.
 *
 * Zero-dependency Node ESM verification enforcing every hard rule from
 * SNOWFLOW_NOTES.md and running all offline physics/geometry suites.
 *
 * Run: `npm run qa` or `node scripts/qa-gate.mjs`
 */

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { resolve, relative, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

let passed = 0;
let failures = 0;

function check(label, ok, detail = "") {
    const tag = ok ? "PASS" : "FAIL";
    console.log(`[${tag}] ${label}${detail ? ` (${detail})` : ""}`);
    if (ok) passed++;
    else failures++;
}

function walkFiles(dir, exts, out = []) {
    if (!existsSync(dir)) return out;
    for (const entry of readdirSync(dir)) {
        const full = resolve(dir, entry);
        const st = statSync(full);
        if (st.isDirectory()) {
            walkFiles(full, exts, out);
        } else if (exts.includes(extname(entry))) {
            out.push(full);
        }
    }
    return out;
}

function stripJsComments(src) {
    return src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:\\])\/\/[^\n]*/g, "$1");
}

function stripWgslCommentsAndDirectives(src) {
    return src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/[^\n]*/g, "")
        .replace(/^\s*#include\s*<[^>]+>/gm, "")
        // Babylon WGSL dialect allows top-level `attribute` and `varying` declarations.
        .replace(/^\s*(attribute|varying)\b/gm, "");
}

// =========================================================================
// 1. Frozen Settings (SNOWFLOW_NOTES.md)
// =========================================================================
console.log("\n=== 1. Frozen Settings (src/core/settings.js) ===");
const { S } = await import("../src/core/settings.js");
check("sunAzimuth === 118", S.sunAzimuth === 118, `got ${S.sunAzimuth}`);
check("sunElevation === 13.0", S.sunElevation === 13.0, `got ${S.sunElevation}`);
check("sunIntensity === 4.2", S.sunIntensity === 4.2, `got ${S.sunIntensity}`);
check("exposure === 0.105", S.exposure === 0.105, `got ${S.exposure}`);
check('tonemap === "agx"', S.tonemap === "agx", `got ${JSON.stringify(S.tonemap)}`);

// =========================================================================
// 2. Full WGSL Reserved-Word Scan across ALL .wgsl files
// =========================================================================
console.log("\n=== 2. WGSL Reserved-Word Scan (src/shaders/**/*.wgsl) ===");

// Complete W3C WGSL Reserved Words specification list (146 words, superset of 132-word base).
const WGSL_RESERVED_WORDS = [
    "NULL", "Self", "abstract", "active", "alignas", "alignof", "as", "asm",
    "asm_fragment", "async", "attribute", "auto", "await", "become", "cast",
    "catch", "class", "co_await", "co_return", "co_yield", "coherent",
    "column_major", "common", "compile", "compile_fragment", "concept",
    "const_cast", "consteval", "constexpr", "constinit", "crate", "debugger",
    "decltype", "delete", "demote", "demote_to_helper", "do", "dynamic_cast",
    "enum", "explicit", "export", "extends", "extern", "external", "fallthrough",
    "filter", "final", "finally", "friend", "from", "fxgroup", "get", "goto",
    "groupshared", "highp", "impl", "implements", "import", "inline",
    "instanceof", "interface", "layout", "lowp", "macro", "macro_rules", "match",
    "mediump", "meta", "mod", "module", "move", "mut", "mutable", "namespace",
    "new", "nil", "noexcept", "noinline", "nointerpolation", "non_coherent",
    "noncoherent", "noperspective", "null", "nullptr", "of", "operator",
    "package", "packoffset", "partition", "pass", "patch", "pixelfragment",
    "precise", "precision", "premerge", "priv", "protected", "pub", "public",
    "readonly", "ref", "regardless", "register", "reinterpret_cast", "require",
    "resource", "restrict", "self", "set", "shared", "sizeof", "smooth", "snorm",
    "static", "static_assert", "static_cast", "std", "subroutine", "super",
    "target", "template", "this", "thread_local", "throw", "trait", "try",
    "type", "typedef", "typeid", "typename", "typeof", "union", "unless",
    "unorm", "unsafe", "unsized", "use", "using", "varying", "virtual",
    "volatile", "wgsl", "where", "with", "writeonly", "yield",
];

// Also guard WGSL contextual keyword `sample` as an identifier per SNOWFLOW_NOTES.md.
const RESERVED_SET = new Set([...WGSL_RESERVED_WORDS, "sample"]);
const wgslFiles = walkFiles(resolve(ROOT, "src/shaders"), [".wgsl"]).sort();
const reservedHits = [];

for (const file of wgslFiles) {
    const rel = relative(ROOT, file).replace(/\\/g, "/");
    const cleaned = stripWgslCommentsAndDirectives(readFileSync(file, "utf8"));
    const lines = cleaned.split(/\r?\n/);
    for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        const tokens = line.match(/\b[A-Za-z_][A-Za-z0-9_]*\b/g);
        if (!tokens) continue;
        for (const tok of tokens) {
            if (RESERVED_SET.has(tok)) {
                reservedHits.push(`${rel}:${li + 1}:${tok}`);
            }
        }
    }
}
check(
    `WGSL reserved-word scan (${WGSL_RESERVED_WORDS.length} spec words + sample across ${wgslFiles.length} shaders)`,
    reservedHits.length === 0,
    reservedHits.length ? reservedHits.slice(0, 12).join(", ") : `0 hits`
);

// =========================================================================
// 3. Shader Registration & #include<...> Resolution
// =========================================================================
console.log("\n=== 3. Shader Registration & #include Resolution ===");

function extractRawWgslImports(jsFile) {
    const dir = dirname(jsFile);
    const src = stripJsComments(readFileSync(jsFile, "utf8"));
    const imported = new Set();
    const re = /import\s+\w+\s+from\s+["']([^"']+\.wgsl)\?raw["']/g;
    let m;
    while ((m = re.exec(src)) !== null) {
        imported.add(resolve(dir, m[1]));
    }
    return imported;
}

const registryPath = resolve(ROOT, "src/shaders/registry.js");
const postChainPath = resolve(ROOT, "src/post/postChain.js");
const registeredFiles = new Set([
    ...extractRawWgslImports(registryPath),
    ...extractRawWgslImports(postChainPath),
]);

const unregistered = wgslFiles
    .filter((f) => !registeredFiles.has(f))
    .map((f) => relative(ROOT, f).replace(/\\/g, "/"));
check(
    "Every .wgsl file is registered in registry.js or postChain.js",
    unregistered.length === 0,
    unregistered.length ? `unregistered: ${unregistered.join(", ")}` : `${wgslFiles.length}/${wgslFiles.length} registered`
);

// Extract registered include keys from registry.js and postChain.js
const registeredIncludes = new Set();
{
    const regSrc = stripJsComments(readFileSync(registryPath, "utf8"));
    const blockMatch = regSrc.match(/const\s+INCLUDES\s*=\s*\{([\s\S]*?)\};/);
    if (blockMatch) {
        const keyRe = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/gm;
        let km;
        while ((km = keyRe.exec(blockMatch[1])) !== null) {
            registeredIncludes.add(km[1]);
        }
    }
    const postSrc = stripJsComments(readFileSync(postChainPath, "utf8"));
    const postIncRe = /IncludesShadersStoreWGSL\[["']([^"']+)["']\]/g;
    let pm;
    while ((pm = postIncRe.exec(postSrc)) !== null) {
        registeredIncludes.add(pm[1]);
    }
}

const missingIncludes = [];
let includeRefCount = 0;
for (const file of wgslFiles) {
    const rel = relative(ROOT, file).replace(/\\/g, "/");
    const raw = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/[^\n]*/g, "");
    const incRe = /#include\s*<([^>]+)>/g;
    let m;
    while ((m = incRe.exec(raw)) !== null) {
        includeRefCount++;
        const key = m[1].trim();
        if (!registeredIncludes.has(key)) {
            missingIncludes.push(`${rel}:#include<${key}>`);
        }
    }
}
check(
    "Every #include<...> resolves to a registered include key",
    missingIncludes.length === 0,
    missingIncludes.length ? missingIncludes.join(", ") : `${includeRefCount} directives across ${registeredIncludes.size} keys`
);

// =========================================================================
// 4. Reachable Graph: ShaderMaterial whenReady() & Zero Stock Materials/Lights
// =========================================================================
console.log("\n=== 4. Reachable Module Graph (Materials, Lights & Warm-Up) ===");

const entryPath = resolve(ROOT, "src/main.js");
const reachable = new Set();
const queue = [entryPath];
while (queue.length > 0) {
    const cur = queue.pop();
    if (reachable.has(cur) || !existsSync(cur)) continue;
    reachable.add(cur);
    const src = stripJsComments(readFileSync(cur, "utf8"));
    const importRe = /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?["'](\.[^"']+)["']/g;
    let m;
    while ((m = importRe.exec(src)) !== null) {
        const spec = m[1];
        if (spec.includes("?raw") || spec.endsWith(".wgsl")) continue;
        let target = resolve(dirname(cur), spec);
        if (!existsSync(target) && existsSync(target + ".js")) target += ".js";
        if (existsSync(target) && statSync(target).isFile()) {
            queue.push(target);
        }
    }
}

const BANNED_STOCK = [
    "StandardMaterial",
    "PBRMaterial",
    "PBRMetallicRoughnessMaterial",
    "PBRSpecularGlossinessMaterial",
    "DirectionalLight",
    "HemisphericLight",
    "PointLight",
    "SpotLight",
];
const bannedHits = [];
const shaderMatModules = [];
const unguardedShaderMats = [];
const mainSrc = stripJsComments(readFileSync(entryPath, "utf8"));

for (const file of [...reachable].sort()) {
    const rel = relative(ROOT, file).replace(/\\/g, "/");
    const src = stripJsComments(readFileSync(file, "utf8"));
    for (const sym of BANNED_STOCK) {
        if (new RegExp(`\\b${sym}\\b`).test(src)) {
            bannedHits.push(`${rel}:${sym}`);
        }
    }
    if (/\bnew\s+ShaderMaterial\b/.test(src)) {
        shaderMatModules.push(rel);
        const hasSelfWarmUp = /\bwhenReady\s*\(/.test(src);
        // sky.js warms LUTs inside Sky and warms sky.material in main.js
        const hasMainWarmUp = rel === "src/render/sky.js" && /\bwhenReady\s*\(\s*sky\.material\b/.test(mainSrc);
        const hasWarmUpMethod = /\basync\s+warmUp\s*\(/.test(src);
        if (!((hasSelfWarmUp && hasWarmUpMethod) || (hasSelfWarmUp && hasMainWarmUp))) {
            unguardedShaderMats.push(rel);
        }
    }
}

check(
    `Zero StandardMaterial/PBRMaterial/stock Babylon lights in reachable modules (${reachable.size} files)`,
    bannedHits.length === 0,
    bannedHits.length ? bannedHits.join(", ") : "clean"
);
check(
    `Every reachable ShaderMaterial module has whenReady() warm-up (${shaderMatModules.length} modules)`,
    unguardedShaderMats.length === 0 && shaderMatModules.length > 0,
    unguardedShaderMats.length ? `missing warmUp: ${unguardedShaderMats.join(", ")}` : shaderMatModules.join(", ")
);

const r13Hooks = [
    ["monuments.registerPrepass", /\bmonuments\.registerPrepass\s*\(/],
    ["monuments.warmUp", /\bmonuments\.warmUp\s*\(/],
    ["monuments.finishWarmUp", /\bmonuments\.finishWarmUp\s*\(/],
    ["monuments.update", /\bmonuments\.update\s*\(/],
    ["monuments.resolveWalkCollision", /\bmonuments\.resolveWalkCollision\s*\(/],
    ["monuments.resolveWormCollision", /\bmonuments\.resolveWormCollision\s*\(/],
    ["monuments.reset", /\bmonuments\.reset\s*\(/],
    ["shadows.setHeightBounds", /\bshadows\.setHeightBounds\s*\(/],
    ["monuments.triangles", /\bmonuments\.triangles\b/],
];
const missingR13 = r13Hooks.filter(([, re]) => !re.test(mainSrc)).map(([name]) => name);
check(
    "Round 13 brutalist monuments wired cleanly in src/main.js (prepass, shadows, collisions, warmUp, reset, stats)",
    missingR13.length === 0,
    missingR13.length ? `missing: ${missingR13.join(", ")}` : "all 9 hooks wired"
);

const r15Hooks = [
    ["new SpiceBeacon", /\bnew\s+SpiceBeacon\s*\(/],
    ["new DesertSkimmers", /\bnew\s+DesertSkimmers\s*\(/],
    ["beacon.warmUp", /\bbeacon\.warmUp\s*\(/],
    ["skimmers.warmUp", /\bskimmers\.warmUp\s*\(/],
    ["beacon.update", /\bbeacon\.update\s*\(/],
    ["skimmers.update", /\bskimmers\.update\s*\(/],
    ["spells.extraLight", /\bspells\.extraLight\b/],
];
const missingR15 = r15Hooks.filter(([, re]) => !re.test(mainSrc)).map(([name]) => name);
check(
    "Round 15 SpiceBeacon & DesertSkimmers wired cleanly in src/main.js (warmUp, update, dynamic spice light)",
    missingR15.length === 0,
    missingR15.length ? `missing: ${missingR15.join(", ")}` : "all 7 hooks wired"
);

// Babylon WGSL vertex signature & Color3 uniform type guards
const badVertSigs = [];
for (const f of walkFiles(resolve(ROOT, "src", "shaders"), [".wgsl"])) {
    if (!f.endsWith(".vertex.wgsl")) continue;
    const s = readFileSync(f, "utf8");
    if (/->\s*VertexOutputs\b/.test(s)) badVertSigs.push(relative(ROOT, f).replace(/\\/g, "/"));
}
const badSunRad = [];
for (const file of [...reachable].sort()) {
    const s = stripJsComments(readFileSync(file, "utf8"));
    if (/setVector3\s*\(\s*["']sunRadiance["']/.test(s)) badSunRad.push(relative(ROOT, file).replace(/\\/g, "/"));
}
check(
    "All .vertex.wgsl shaders use Babylon FragmentInputs return type and Color3 for sunRadiance",
    badVertSigs.length === 0 && badSunRad.length === 0,
    badVertSigs.length || badSunRad.length ? `vert=[${badVertSigs}] sunRad=[${badSunRad}]` : "clean"
);

const r16Hooks = [
    ["new StartMenu", /\bnew\s+StartMenu\s*\(/],
    ["figure.setOutfit", /\bfigure\.setOutfit\s*\(/],
    ["spells.onShockwave", /\bspells\.onShockwave\b/],
    ["spells.onFeat", /\bspells\.onFeat\b/],
    ["rig.menuMode", /\brig\.menuMode\b/],
];
const missingR16 = r16Hooks.filter(([, re]) => !re.test(mainSrc)).map(([name]) => name);
check(
    "Round 16 StartMenu, outfit swap, and dual-kit hooks wired cleanly in src/main.js",
    missingR16.length === 0,
    missingR16.length ? `missing: ${missingR16.join(", ")}` : "all 5 hooks wired"
);

// =========================================================================
// 5. Syntax Validation (`node --check`) on EVERY .js/.mjs in src/ & scripts/
// =========================================================================
console.log("\n=== 5. Syntax Validation (node --check) ===");

const jsFiles = [
    ...walkFiles(resolve(ROOT, "src"), [".js", ".mjs"]),
    ...walkFiles(resolve(ROOT, "scripts"), [".js", ".mjs"]),
].sort();

const syntaxErrors = [];
for (const file of jsFiles) {
    try {
        execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
    } catch (err) {
        const rel = relative(ROOT, file).replace(/\\/g, "/");
        syntaxErrors.push(`${rel}: ${(err.stderr || err.message || "").toString().trim().split("\n")[0]}`);
    }
}
check(
    `node --check passes on all ${jsFiles.length} JS/MJS files in src/ and scripts/`,
    syntaxErrors.length === 0,
    syntaxErrors.length ? syntaxErrors.join(" | ") : `${jsFiles.length}/${jsFiles.length} valid`
);

// =========================================================================
// 6. Boot DOM IDs, Title & Exact Failing-Stage Error Reporting
// =========================================================================
console.log("\n=== 6. Boot DOM Contract & Failing-Stage Reporting ===");

const htmlSrc = readFileSync(resolve(ROOT, "index.html"), "utf8");
const REQUIRED_IDS = ["view", "boot", "boot-bar", "boot-phase", "hint", "nogpu"];
const missingIds = REQUIRED_IDS.filter((id) => !new RegExp(`\\bid=["']${id}["']`).test(htmlSrc));
check(
    "index.html preserves all 6 boot DOM IDs",
    missingIds.length === 0,
    missingIds.length ? `missing: ${missingIds.join(", ")}` : REQUIRED_IDS.join(", ")
);
check(
    "index.html has <title>SANDWORM</title>",
    /<title>\s*SANDWORM\s*<\/title>/.test(htmlSrc)
);

const loadingSrc = readFileSync(resolve(ROOT, "src/core/loading.js"), "utf8");
const hasStageExport = /export\s+function\s+stage\s*\(\)/.test(loadingSrc) && /currentStage\s*=\s*text/.test(loadingSrc);
const mainFailCalls = [...mainSrc.matchAll(/loading\.fail\s*\(([\s\S]*?)\)\s*;/g)].map((m) => m[1]);
const allFailsReportStage = mainFailCalls.length >= 3 && mainFailCalls.every((arg) => /loading\.stage\s*\(\)/.test(arg));
const noEmDashInFail = mainFailCalls.every((arg) => !arg.includes("\u2014"));
check(
    "loading.js exports stage() and main.js reports exact failing stage in all loading.fail() calls",
    hasStageExport && allFailsReportStage && noEmDashInFail,
    `stageExport=${hasStageExport}, failCalls=${mainFailCalls.length}, allStage=${allFailsReportStage}, noEmDash=${noEmDashInFail}`
);

// =========================================================================
// 7. License & Attribution Integrity
// =========================================================================
console.log("\n=== 7. LICENSE & README Attribution ===");

const licenseSrc = readFileSync(resolve(ROOT, "LICENSE"), "utf8");
check(
    "LICENSE intact (MIT License + Maksymilian Dendura)",
    licenseSrc.includes("MIT License") && licenseSrc.includes("Maksymilian Dendura")
);

const readmeSrc = readFileSync(resolve(ROOT, "README.md"), "utf8");
check(
    "README.md credits Noniv + MIT",
    readmeSrc.includes("Noniv") && /\bMIT\b/.test(readmeSrc)
);

// =========================================================================
// 8. Offline Verification Suites
// =========================================================================
console.log("\n=== 8. Offline Verification Suites ===");

const SUITES = [
    "scripts/verify-contact.mjs",
    "scripts/verify-worm.mjs",
    "scripts/verify-obstacles.mjs",
    "scripts/verify-scarf.mjs",
    "scripts/verify-monuments.mjs",
    "scripts/verify-r15.mjs",
    "scripts/verify-r16.mjs",
];

for (const rel of SUITES) {
    const abs = resolve(ROOT, rel);
    const res = spawnSync(process.execPath, [abs], {
        cwd: ROOT,
        encoding: "utf8",
    });
    const ok = res.status === 0;
    const outLines = (res.stdout || "").trim().split(/\r?\n/);
    const passLines = outLines.filter((l) => l.startsWith("[PASS]")).length;
    const summaryLine = outLines.find((l) => l.startsWith("Summary:")) || "";
    check(
        `Suite ${rel} exits 0`,
        ok,
        ok ? `${passLines} checks passed` : `exit=${res.status} ${summaryLine || (res.stderr || "").trim().slice(0, 160)}`
    );
}

console.log(`\nQA Gate Summary: ${passed} passed, ${failures} failed (${passed + failures} total)`);
if (failures > 0) process.exit(1);
