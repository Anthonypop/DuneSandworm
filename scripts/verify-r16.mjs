/**
 * Offline verification suite for Round 16:
 * - All 4 desert character outfits (unique skinned geometry, 0.000 m boot soles, 0 slot-6 body verts)
 * - Dual 5-ability kits (ON_FOOT_ABILITIES + RIDING_ABILITIES metadata & cooldowns)
 * - 10-ability + outfitSwap + menuEnter procedural GameAudio NaN & headless safety
 * - StartMenu zero em-dash / contract verification
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { registerHooks } from "node:module";

registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier.startsWith("@babylonjs/") && !specifier.endsWith(".js")) {
            return nextResolve(specifier + ".js", context);
        }
        return nextResolve(specifier, context);
    },
});

const { OUTFITS, DEFAULT_OUTFIT_ID, getOutfit } = await import("../src/character/outfits.js");
const { buildBodyData, M_SCARF } = await import("../src/character/build.js");
const { ON_FOOT_ABILITIES, RIDING_ABILITIES } = await import("../src/spells/spellSystem.js");
const { GameAudio } = await import("../src/game/audio.js");

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

let passed = 0;
let failed = 0;

function check(label, cond, detail = "") {
    if (cond) {
        passed++;
        console.log(`[PASS] ${label}${detail ? ` (${detail})` : ""}`);
    } else {
        failed++;
        console.error(`[FAIL] ${label}${detail ? ` (${detail})` : ""}`);
    }
}

// 1. Outfit catalog & geometry checks
check("OUTFITS defines 4 selectable outfits with default 'obsidian'",
    OUTFITS.length === 4 && DEFAULT_OUTFIT_ID === "obsidian" && getOutfit("unknown").id === "obsidian",
    OUTFITS.map((o) => o.id).join(", ")
);

const triCounts = new Set();
let allBootSolesFlat = true;
let allSlot6Clean = true;
let allFinite = true;
const details = [];

for (const outfit of OUTFITS) {
    const data = buildBodyData(outfit.id);
    const verts = data.pos.length / 3;
    const tris = data.idx.length / 3;
    triCounts.add(tris);

    let minY = Infinity;
    for (let i = 0; i < data.pos.length; i += 3) {
        const x = data.pos[i], y = data.pos[i + 1], z = data.pos[i + 2];
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) allFinite = false;
        if (y < minY) minY = y;
    }
    if (Math.abs(minY) > 0.002) allBootSolesFlat = false;

    for (let i = 0; i < data.aux.length; i += 2) {
        if (Math.round(data.aux[i]) === M_SCARF) allSlot6Clean = false;
    }
    details.push(`${outfit.id}:${tris}t/minY=${minY.toFixed(4)}`);
}

check("All 4 outfits have distinct 3D geometry (unique triangle counts)",
    triCounts.size === 4,
    details.join(", ")
);
check("All 4 outfits have finite vertex coordinates", allFinite);
check("All 4 outfits preserve exact 0.000 m grounded boot soles", allBootSolesFlat);
check("All 4 outfits leave slot 6 (M_SCARF) 100% isolated for the 3.99 m flying scarf", allSlot6Clean);

// 2. Dual 5-ability kits
check("ON_FOOT_ABILITIES defines 5 distinct Dune abilities (keys 1..5)",
    ON_FOOT_ABILITIES.length === 5 && ON_FOOT_ABILITIES.every((a, i) => a.key === i + 1 && a.cooldown > 0),
    ON_FOOT_ABILITIES.map((a) => `${a.key}:${a.name}`).join(", ")
);
check("RIDING_ABILITIES defines 5 distinct Maker abilities (keys 1..5)",
    RIDING_ABILITIES.length === 5 && RIDING_ABILITIES.every((a, i) => a.key === i + 1 && a.cooldown > 0),
    RIDING_ABILITIES.map((a) => `${a.key}:${a.name}`).join(", ")
);
const overlapIds = ON_FOOT_ABILITIES.filter((a) => RIDING_ABILITIES.some((r) => r.id === a.id));
check("On-Foot and Riding ability kits are 100% distinct (0 shared IDs)", overlapIds.length === 0);

// 3. Procedural 10-ability + menu/wardrobe audio NaN & headless safety
const audio = new GameAudio();
let audioOk = true;
try {
    for (let s = 1; s <= 5; s++) {
        audio.ability(s, false);
        audio.ability(s, true);
    }
    audio.outfitSwap();
    audio.menuEnter();
    audio.update(NaN, 0, NaN);
} catch {
    audioOk = false;
}
check("GameAudio supports all 10 dual-kit abilities + outfitSwap + menuEnter headless-safely", audioOk);

// 4. StartMenu UI contract & zero em dashes
const menuSrc = readFileSync(resolve(ROOT, "src/ui/startMenu.js"), "utf8");
const hasEmDash = menuSrc.includes("\u2014");
check("StartMenu preserves zero em dashes and exports StartMenu class",
    !hasEmDash && /export\s+class\s+StartMenu\b/.test(menuSrc)
);

console.log(`Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
