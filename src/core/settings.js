/**
 * Central tuning + toggle store.
 *
 * `S` is a flat plain object read directly by systems every frame. No getters,
 * no proxies, no allocation. `SCHEMA` is metadata the settings overlay builds
 * its widgets from, and `onChange` lets systems react to edits that need work
 * (rebuilding a render target, re-freezing a material) rather than just being
 * sampled next frame.
 *
 * Quality: the title screen stores the player pick in localStorage under
 * "sandworm-quality" and on `window.__SANDWORM_QUALITY`. The CEO wires boot
 * to call `applyPreset(window.__SANDWORM_QUALITY || "medium")` at the very
 * start of boot, before the engine, terrain, deformation and post chain are
 * built. Early application matters because `deformResolution` is read once
 * when the deformation system is constructed, while `resolutionScale` also
 * has a live `onChange` listener in main.js for later switches.
 */

/** @type {Record<string, number|boolean|string>} */
export const S = {
    // ---------------------------------------------------------------- quality
    // Defaults below match the "medium" preset exactly, so the game boots at
    // medium even before applyPreset runs.
    preset: "medium",
    resolutionScale: 0.85,

    // ---------------------------------------------------------------- shadows
    // Cascade map sizes, read by ShadowSystem at construction and again on
    // change, where the render targets resize in place. Cascade 0 carries
    // the worm self-shadow and the trench walls, so it keeps full size at
    // medium. Cascades 1 and 2 share the far size. Their texels already
    // cover 6 cm and 22 cm of ground at 2048, so halving them costs soft
    // edges in the haze zone and buys back half the shadow raster work.
    shadowResolution: 2048,
    shadowFarResolution: 1024,
    /** Scale on the cascade split distances (30, 105, 330 m at 1.0). */
    shadowDistance: 1.0,

    // ------------------------------------------------------------------- sun
    sunAzimuth: 118, // degrees, compass bearing of the sun
    // Desert morning light. Higher than the old snow setup, so dune faces
    // keep shape and the sun carries real energy, while staying low enough
    // for long raking shadows across the slip faces.
    sunElevation: 17.0,
    sunIntensity: 4.6,
    sunTempWarm: 0.95, // 0 = neutral white, 1 = full warm low-sun tint
    ambientIntensity: 1.05,
    ambientBlue: 0.55, // strength of the cool shadow shift, softened for sand

    // ------------------------------------------------------------- atmosphere
    // Dust haze: a touch denser than the snow fog, starting a little further
    // out so the near dunes stay crisp and the far field melts warm.
    fogDensity: 0.0088,
    fogHeightFalloff: 0.04,
    fogStart: 32,
    aerialStrength: 1.1,
    // Degrees. Drives ripple shear and dune orientation. Held well away from
    // `sunAzimuth`: ripple ridges run along the wind, so when the two align
    // the sun rakes down every ridge, lights both flanks identically and the
    // fine structure reads as flat ground.
    windDirection: 42,
    windStrength: 1.0,
    /** Far-field mountain range on the skybox. */
    showMountains: true,
    /** Peak height of that range, metres. */
    mountainHeight: 2150,
    /** Strength of the volumetric shafts spilling past dune crests. */
    shaftStrength: 0.30,

    // ------------------------------------------------------------------- sand
    glintIntensity: 0.42, // sand grain sparkle
    glintGrazing: 0.72, // how hard the grazing-angle gate bites
    sssStrength: 0.9, // warm sand bounce through the surface layer
    sssRadius: 1.0,
    detailNormalStrength: 1.0,
    macroHeightScale: 1.0,
    sastrugiStrength: 1.0, // wind ripple strength, key name kept for systems

    // ----------------------------------------------------------- deformation
    deformDepth: 1.0,
    deformBerm: 1.0,
    refillRate: 1.0,
    deformResolution: 1024,

    // -------------------------------------------------------------- worm wake
    /** Height of the trench wall thrown by a carve, as a multiple of 1.45 m. */
    wakeHeight: 1.0,
    /** Density of the sand plume shed off the trench wall lip. */
    wakeSpray: 0.8,
    /** Screen-space speed streaks while riding. */
    windStreaks: true,
    streakStrength: 1.0,

    // -------------------------------------------------------------- abilities
    /** Master toggle. Off cancels everything in flight and hides both meshes. */
    showSpells: true,
    /** Brightness of the dynamic lights the abilities emit. */
    spellLight: 1.0,
    /** Density of the spray every ability throws. */
    spellSpray: 0.8,
    /**
     * Artistic scale on the spice flow absorption path, deep amber at one
     * end and pale gold at the other. The right value depends on the sun
     * elevation, so it is a slider rather than a constant.
     */
    waterDepthTint: 1.0,

    // ------------------------------------------------------------------ post
    taa: true,
    ssr: false,
    dof: false,
    bloom: true,
    grain: true,
    sharpen: true,
    tonemap: "agx", // "agx" | "aces" | "none"
    // Sand reflects far less than snow, so exposure sits about half a stop
    // above the old snow value. Lit dune faces land bright and warm under
    // AgX, with headroom left before the shoulder flattens them.
    exposure: 0.15,
    contrast: 1.10,
    bloomStrength: 0.26,
    vignetteStrength: 0.32,
    grainStrength: 0.02,
    sharpenStrength: 0.6,

    // --------------------------------------------------------------- systems
    showTerrain: true,
    showCharacter: true,
    showWake: true,
    showLightShafts: true,
    wireframe: false,
    freezeTime: false,

    // ----------------------------------------------------------------- debug
    debugView: "beauty", // beauty | deform | normals | depth | cascades | footprint | fineNormals
};

/**
 * Widget metadata. `t`: "f" float slider, "b" bool toggle, "e" enum.
 * Labels speak sand and abilities. Keys keep their original names because
 * systems across the game read them every frame.
 * @type {{group:string, items:Array<{k:string,l:string,t:string,min?:number,max?:number,step?:number,opts?:string[]}>}[]}
 */
export const SCHEMA = [
    {
        group: "Sun & Sky",
        items: [
            { k: "sunAzimuth", l: "Azimuth", t: "f", min: 0, max: 360, step: 1 },
            { k: "sunElevation", l: "Elevation", t: "f", min: 0.5, max: 45, step: 0.1 },
            { k: "sunIntensity", l: "Intensity", t: "f", min: 0, max: 10, step: 0.05 },
            { k: "sunTempWarm", l: "Warmth", t: "f", min: 0, max: 1, step: 0.01 },
            { k: "ambientIntensity", l: "Ambient", t: "f", min: 0, max: 3, step: 0.01 },
            { k: "ambientBlue", l: "Cool shadow", t: "f", min: 0, max: 2, step: 0.01 },
        ],
    },
    {
        group: "Atmosphere",
        items: [
            { k: "fogDensity", l: "Dust density", t: "f", min: 0, max: 0.03, step: 0.0001 },
            { k: "fogHeightFalloff", l: "Height falloff", t: "f", min: 0, max: 0.3, step: 0.001 },
            { k: "aerialStrength", l: "Aerial persp.", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "windDirection", l: "Wind dir", t: "f", min: 0, max: 360, step: 1 },
            { k: "windStrength", l: "Wind strength", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "showMountains", l: "Far range", t: "b" },
            { k: "mountainHeight", l: "Range height", t: "f", min: 0, max: 2500, step: 10 },
            { k: "showLightShafts", l: "Light shafts", t: "b" },
            { k: "shaftStrength", l: "Shaft amt", t: "f", min: 0, max: 2, step: 0.01 },
        ],
    },
    {
        group: "Sand",
        items: [
            { k: "glintIntensity", l: "Grain glint", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "glintGrazing", l: "Glint gate", t: "f", min: 0, max: 1, step: 0.01 },
            { k: "sssStrength", l: "Sand bounce", t: "f", min: 0, max: 3, step: 0.01 },
            { k: "sssRadius", l: "Bounce radius", t: "f", min: 0.1, max: 3, step: 0.01 },
            { k: "detailNormalStrength", l: "Detail normals", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "macroHeightScale", l: "Dune height", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "sastrugiStrength", l: "Wind ripples", t: "f", min: 0, max: 2, step: 0.01 },
        ],
    },
    {
        group: "Sand Deformation",
        items: [
            { k: "deformDepth", l: "Trench depth", t: "f", min: 0, max: 3, step: 0.01 },
            { k: "deformBerm", l: "Berm mass", t: "f", min: 0, max: 3, step: 0.01 },
            { k: "refillRate", l: "Sand refill", t: "f", min: 0, max: 4, step: 0.01 },
        ],
    },
    {
        group: "Worm Wake",
        items: [
            { k: "wakeHeight", l: "Trench wall", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "wakeSpray", l: "Sand plume", t: "f", min: 0, max: 2.5, step: 0.01 },
            { k: "windStreaks", l: "Speed streaks", t: "b" },
            { k: "streakStrength", l: "Streak amt", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "showWake", l: "Trench mesh", t: "b" },
        ],
    },
    {
        group: "Abilities",
        items: [
            { k: "showSpells", l: "Abilities", t: "b" },
            { k: "spellLight", l: "Ability light", t: "f", min: 0, max: 3, step: 0.01 },
            { k: "spellSpray", l: "Ability spray", t: "f", min: 0, max: 2.5, step: 0.01 },
            { k: "waterDepthTint", l: "Spice depth", t: "f", min: 0, max: 3, step: 0.01 },
        ],
    },
    {
        group: "Shadows",
        items: [
            { k: "shadowResolution", l: "Near cascade", t: "f", min: 512, max: 2048, step: 512 },
            { k: "shadowFarResolution", l: "Far cascades", t: "f", min: 256, max: 2048, step: 256 },
            { k: "shadowDistance", l: "Shadow reach", t: "f", min: 0.5, max: 1.3, step: 0.05 },
        ],
    },
    {
        group: "Post",
        items: [
            { k: "taa", l: "TAA", t: "b" },
            { k: "ssr", l: "SSR (crystal)", t: "b" },
            { k: "dof", l: "Depth of field", t: "b" },
            { k: "bloom", l: "Bloom", t: "b" },
            { k: "grain", l: "Film grain", t: "b" },
            { k: "sharpen", l: "Sharpen", t: "b" },
            { k: "tonemap", l: "Tonemap", t: "e", opts: ["agx", "aces", "none"] },
            { k: "exposure", l: "Exposure", t: "f", min: 0.01, max: 0.6, step: 0.005 },
            { k: "contrast", l: "Contrast", t: "f", min: 0.5, max: 2, step: 0.01 },
            { k: "bloomStrength", l: "Bloom amt", t: "f", min: 0, max: 1, step: 0.005 },
            { k: "grainStrength", l: "Grain amt", t: "f", min: 0, max: 0.1, step: 0.001 },
            { k: "sharpenStrength", l: "Sharpen amt", t: "f", min: 0, max: 1, step: 0.01 },
        ],
    },
    {
        group: "Systems",
        items: [
            { k: "showTerrain", l: "Terrain", t: "b" },
            { k: "showCharacter", l: "Rider", t: "b" },
            { k: "wireframe", l: "Wireframe", t: "b" },
            { k: "freezeTime", l: "Freeze time", t: "b" },
            { k: "resolutionScale", l: "Resolution", t: "f", min: 0.5, max: 1.5, step: 0.05 },
            {
                k: "debugView", l: "Debug view", t: "e",
                opts: ["beauty", "deform", "normals", "depth", "cascades", "footprint",
                       "fineNormals", "shadow", "ndotl", "shadowMap", "albedo"],
            },
        ],
    },
];

/**
 * Quality presets. Every preset lists the full key set, so switching back
 * restores values a lower preset turned down. Exposure and contrast stay
 * equal across presets, holding one warm desert look at every tier. Spray,
 * glint and detail keys scale the per frame cost of particles and shading.
 * The `S` defaults above match "medium" value for value.
 */
export const PRESETS = {
    low: {
        resolutionScale: 0.65,
        deformResolution: 512,
        shadowResolution: 1024,
        shadowFarResolution: 512,
        shadowDistance: 0.7,
        taa: false,
        ssr: false,
        dof: false,
        bloom: true,
        bloomStrength: 0.2,
        grain: false,
        grainStrength: 0.02,
        sharpen: true,
        sharpenStrength: 0.7,
        exposure: 0.15,
        contrast: 1.10,
        wakeSpray: 0.45,
        spellSpray: 0.45,
        spellLight: 0.8,
        glintIntensity: 0.22,
        detailNormalStrength: 0.6,
        sastrugiStrength: 0.6,
        showLightShafts: false,
        shaftStrength: 0.15,
        streakStrength: 0.6,
    },
    medium: {
        resolutionScale: 0.85,
        deformResolution: 1024,
        shadowResolution: 2048,
        shadowFarResolution: 1024,
        shadowDistance: 1.0,
        taa: true,
        ssr: false,
        dof: false,
        bloom: true,
        bloomStrength: 0.26,
        grain: true,
        grainStrength: 0.02,
        sharpen: true,
        sharpenStrength: 0.6,
        exposure: 0.15,
        contrast: 1.10,
        wakeSpray: 0.8,
        spellSpray: 0.8,
        spellLight: 1.0,
        glintIntensity: 0.42,
        detailNormalStrength: 1.0,
        sastrugiStrength: 1.0,
        showLightShafts: true,
        shaftStrength: 0.30,
        streakStrength: 1.0,
    },
    high: {
        resolutionScale: 1.0,
        deformResolution: 2048,
        shadowResolution: 2048,
        shadowFarResolution: 2048,
        shadowDistance: 1.1,
        taa: true,
        ssr: true,
        dof: true,
        bloom: true,
        bloomStrength: 0.3,
        grain: true,
        grainStrength: 0.022,
        sharpen: true,
        sharpenStrength: 0.45,
        exposure: 0.15,
        contrast: 1.10,
        wakeSpray: 1.2,
        spellSpray: 1.2,
        spellLight: 1.15,
        glintIntensity: 0.6,
        detailNormalStrength: 1.15,
        sastrugiStrength: 1.1,
        showLightShafts: true,
        shaftStrength: 0.4,
        streakStrength: 1.0,
    },
};

/** @type {Map<string, Set<(v:any, k:string) => void>>} */
const listeners = new Map();

/**
 * Subscribe to a settings key. Returns an unsubscribe function.
 * @param {string|string[]} keys
 * @param {(v:any, k:string) => void} fn
 */
export function onChange(keys, fn) {
    const list = typeof keys === "string" ? [keys] : keys;
    for (let i = 0; i < list.length; i++) {
        let set = listeners.get(list[i]);
        if (!set) {
            set = new Set();
            listeners.set(list[i], set);
        }
        set.add(fn);
    }
    return () => {
        for (let i = 0; i < list.length; i++) listeners.get(list[i])?.delete(fn);
    };
}

/**
 * Write a settings value and notify subscribers. Never called from the render
 * loop. Callers are the overlay and preset application.
 * @param {string} k
 * @param {number|boolean|string} v
 */
export function set(k, v) {
    if (S[k] === v) return;
    S[k] = v;
    const set_ = listeners.get(k);
    if (set_) for (const fn of set_) fn(v, k);
}

/**
 * Apply a quality preset: "low", "medium" or "high".
 *
 * Every value goes through `set`, so `onChange` subscribers fire for each key
 * whose value actually changes. That includes `resolutionScale`, which
 * main.js listens to for hardware scaling, plus `preset` itself for any
 * overlay sync. Keys sampled per frame (post toggles, spray density, glint)
 * pick the new values up on the next frame. `deformResolution` is read once
 * at deformation construction, so boot application before scene building is
 * the path that sizes the trench buffer.
 *
 * Unknown names leave settings untouched. Returns true when a preset ran.
 * @param {string} name
 * @returns {boolean}
 */
export function applyPreset(name) {
    const key = typeof name === "string" ? name.trim().toLowerCase() : "";
    const p = PRESETS[key];
    if (!p) return false;
    for (const k in p) set(k, p[k]);
    set("preset", key);
    return true;
}
