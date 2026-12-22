/**
 * Character outfit catalogue — 4 distinct Dune-inspired desert silhouettes.
 *
 * Every outfit shares the exact 18-bone skeleton, 0.000 m flat grounded boot
 * soles, and 3.99 m flying banner scarf (material slot 6), while pairing its
 * own bespoke 3D body geometry (see `buildBodyData(outfitId)` in `build.js`)
 * with a calibrated 8-slot linear albedo/roughness palette, fabric BRDF
 * parameters, and hood-rim fur color.
 *
 * Material slot legend (matches `M_*` in `build.js` and `char.fragment.wgsl`):
 *   0  M_ROBE      Primary body suit / tunic / robe panels
 *   1  M_MANTLE    Cloak, capelet, outer hood & overskirt
 *   2  M_TUNIC     Face wrap, linen scarf drape, cowl / gaiter wraps
 *   3  M_LEATHER   Harness, belt, gloves, armor cuirass/greaves, boots
 *   4  M_SKIN      Shadowed face under cowl
 *   5  M_TRIM      Accent trim, buckles, filigree, ties & diadem
 *   6  M_SCARF     3.99 m simulated flying banner scarf (strictly cloth-only!)
 *   7  M_HARDWARE  Maker hooks, canisters, tubes, gilded hardware
 */

export const DEFAULT_OUTFIT_ID = "obsidian";

/**
 * @typedef {Object} CharacterOutfit
 * @property {string} id
 * @property {string} name
 * @property {string} tag
 * @property {string} scarfName
 * @property {[string, string, string]} swatches
 * @property {number[][]} palette   8 x [r, g, b, roughness]
 * @property {number[][]} params    8 x [sheen, anisotropy, transmission, weaveDepth]
 * @property {[number, number, number]} furColor
 */

/** @type {CharacterOutfit[]} */
export const OUTFITS = [
    {
        id: "obsidian",
        name: "OBSIDIAN RIDER",
        tag: "STILLSUIT NOMAD",
        scarfName: "ASH-GREY BANNER",
        swatches: ["#1b1a1e", "#d46a28", "#8f8d8a"],
        // Exact Round 13 palette preserved 100% verbatim.
        palette: [
            [0.020, 0.019, 0.022, 0.62], // 0 reference black garment, matte soft sheen
            [0.013, 0.013, 0.016, 0.58], // 1 reference deep black hood and cape
            [0.165, 0.132, 0.098, 0.88], // 2 taupe face wrap and chest drape
            [0.055, 0.036, 0.024, 0.55], // 3 harness leather
            [0.135, 0.095, 0.072, 0.85], // 4 skin, deep in shade
            [0.500, 0.150, 0.024, 0.68], // 5 spice accent ties and pennant
            [0.245, 0.242, 0.238, 0.84], // 6 neutral ash-grey weathered banner scarf
            [0.120, 0.085, 0.050, 0.38], // 7 dark bronze hooks and pole
        ],
        params: [
            [0.16, 0.45, 0.03, 0.70], // stillsuit: low sheen, panel seams in shader
            [0.30, 0.45, 0.08, 0.95], // cloak: woven, slight transmission at hem
            [0.32, 0.35, 0.14, 1.05], // face wrap: thin sand cloth
            [0.08, 0.25, 0.01, 0.30], // leather harness
            [0.05, 0.00, 0.08, 0.00], // skin
            [0.28, 0.60, 0.16, 1.00], // spice trim & pennant
            [0.24, 0.45, 0.14, 1.05], // weathered ash-grey banner scarf
            [0.04, 0.35, 0.00, 0.05], // bronze hardware, near smooth
        ],
        furColor: [0.035, 0.033, 0.038],
    },
    {
        id: "drifter",
        name: "BONE DRIFTER",
        tag: "SUN-BLEACHED MONOLITH",
        scarfName: "TERRACOTTA LINEN",
        swatches: ["#c8b594", "#a84426", "#be5834"],
        palette: [
            [0.34, 0.29, 0.22, 0.78],    // 0 M_ROBE: raw oat-bone heavy linen
            [0.42, 0.36, 0.27, 0.82],    // 1 M_MANTLE: warm sand-ecru poncho & cowl
            [0.50, 0.44, 0.35, 0.86],    // 2 M_TUNIC: pale chalk-linen wraps & storm collar
            [0.06, 0.04, 0.03, 0.56],    // 3 M_LEATHER: dark espresso cinch straps & boots
            [0.135, 0.095, 0.072, 0.85], // 4 M_SKIN: face in deep shade
            [0.46, 0.14, 0.05, 0.72],    // 5 M_TRIM: burnt terracotta hem & bindings
            [0.42, 0.16, 0.08, 0.82],    // 6 M_SCARF: rich woven terracotta-sandstone banner
            [0.09, 0.08, 0.075, 0.44],   // 7 M_HARDWARE: matte dark oxide rings & hooks
        ],
        params: [
            [0.26, 0.42, 0.07, 1.00], // raw oat-bone woven monolith tunic
            [0.34, 0.48, 0.11, 1.10], // warm sand-ecru asymmetric poncho & cowl
            [0.36, 0.38, 0.16, 1.12], // pale chalk-linen storm collar & gaiters
            [0.09, 0.24, 0.01, 0.32], // dark espresso leather cinch straps
            [0.05, 0.00, 0.08, 0.00], // skin
            [0.26, 0.50, 0.12, 0.95], // burnt terracotta woven trim
            [0.28, 0.48, 0.16, 1.12], // rich terracotta-sandstone linen scarf
            [0.05, 0.30, 0.00, 0.08], // matte dark oxide hardware
        ],
        furColor: [0.36, 0.30, 0.22],
    },
    {
        id: "scout",
        name: "BADLANDS SCOUT",
        tag: "TACTICAL HARVESTER",
        scarfName: "SAFFRON OCHRE",
        swatches: ["#484b3a", "#9c6028", "#d69a38"],
        palette: [
            [0.08, 0.085, 0.065, 0.68],  // 0 M_ROBE: dark desert olive-charcoal suit
            [0.13, 0.085, 0.055, 0.76],  // 1 M_MANTLE: scorched umber cloak & head-wrap
            [0.24, 0.19, 0.13, 0.84],    // 2 M_TUNIC: dusty taupe face & forearm wrap
            [0.045, 0.042, 0.040, 0.52], // 3 M_LEATHER: weathered charcoal tactical harness
            [0.135, 0.095, 0.072, 0.85], // 4 M_SKIN: face in deep shade
            [0.42, 0.22, 0.08, 0.42],    // 5 M_TRIM: rusted copper buckles & clasps
            [0.52, 0.34, 0.09, 0.80],    // 6 M_SCARF: sunlit saffron-ochre desert banner
            [0.18, 0.17, 0.16, 0.32],    // 7 M_HARDWARE: brushed dark steel canisters & visor
        ],
        params: [
            [0.18, 0.40, 0.03, 0.80], // tactical desert olive-charcoal suit
            [0.28, 0.44, 0.06, 0.96], // scorched umber mantle & recon wrap
            [0.30, 0.36, 0.13, 1.02], // dusty taupe linen wrap
            [0.08, 0.26, 0.01, 0.28], // weathered charcoal tactical rig & pouches
            [0.05, 0.00, 0.08, 0.00], // skin
            [0.08, 0.45, 0.02, 0.18], // rusted copper buckles
            [0.26, 0.50, 0.18, 1.06], // sunlit saffron-ochre desert banner
            [0.04, 0.40, 0.00, 0.04], // brushed dark steel canisters & hooks
        ],
        furColor: [0.14, 0.10, 0.07],
    },
    {
        id: "citadel",
        name: "CITADEL NOMAD",
        tag: "IMPERIAL SILK & BRONZE",
        scarfName: "SAGE-SILVER SILK",
        swatches: ["#2d201a", "#b88234", "#9ab0a8"],
        palette: [
            [0.045, 0.032, 0.026, 0.48], // 0 M_ROBE: deep espresso-obsidian silk
            [0.12, 0.075, 0.045, 0.52],  // 1 M_MANTLE: tarnished dark bronze-plum silk
            [0.26, 0.29, 0.26, 0.76],    // 2 M_TUNIC: pale sage-ash cowl & wrap
            [0.38, 0.25, 0.10, 0.28],    // 3 M_LEATHER: burnished antique bronze cuirass & bracers
            [0.135, 0.095, 0.072, 0.85], // 4 M_SKIN: face in deep shade
            [0.62, 0.42, 0.12, 0.34],    // 5 M_TRIM: royal solar gold filigree & trim
            [0.34, 0.39, 0.37, 0.72],    // 6 M_SCARF: luminous pale sage-silver banner
            [0.54, 0.38, 0.14, 0.24],    // 7 M_HARDWARE: bright imperial gold diadem & hooks
        ],
        params: [
            [0.22, 0.62, 0.04, 0.55], // espresso-obsidian imperial silk
            [0.32, 0.60, 0.09, 0.72], // tarnished dark bronze-plum silk cloak
            [0.34, 0.48, 0.15, 0.85], // pale sage-ash cowl & cummerbund
            [0.06, 0.52, 0.00, 0.06], // burnished antique bronze armor (metallic sheen)
            [0.05, 0.00, 0.08, 0.00], // skin
            [0.10, 0.58, 0.02, 0.12], // royal solar gold trim
            [0.32, 0.62, 0.18, 0.82], // luminous sage-silver silk banner
            [0.05, 0.50, 0.00, 0.04], // bright imperial gold hardware
        ],
        furColor: [0.24, 0.27, 0.24],
    },
];

/**
 * Look up an outfit by id, falling back to the default ("obsidian").
 * @param {string} [id]
 * @returns {CharacterOutfit}
 */
export function getOutfit(id) {
    if (typeof id === "string") {
        for (let i = 0; i < OUTFITS.length; i++) {
            if (OUTFITS[i].id === id) return OUTFITS[i];
        }
    }
    return OUTFITS[0];
}
