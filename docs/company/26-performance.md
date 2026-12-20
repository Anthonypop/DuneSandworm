# 26 Performance Engineer: quality presets and desert defaults

Files touched: `src/core/settings.js`, this report.

## What changed

- `S.preset` defaults to `"medium"`. Every `S` default matches the medium preset value for value, so the game boots at medium even before `applyPreset` runs.
- `PRESETS` now holds `low`, `medium`, `high`. The old `ultra` and `balanced` names are gone.
- `applyPreset(name)` accepts `"low"`, `"medium"`, `"high"` (case and surrounding spaces forgiven). Each value goes through the existing `set` helper, so `onChange` subscribers fire for every key whose value changes, including `resolutionScale` (main.js listens for hardware scaling) and `preset` itself. Unknown names leave settings untouched and return `false`. A successful call returns `true`.
- Every preset lists the full key set, so switching back up restores values a lower preset turned down.
- Exports kept: `S`, `SCHEMA`, `onChange`, plus the existing `PRESETS`, `set`, `applyPreset`. All 55 original `S` keys survive with their original names, including `showSpells`, `spellSpray`, `waterDepthTint` and `sastrugiStrength`, because systems read them every frame.
- SCHEMA labels now speak sand and abilities: groups Sand, Sand Deformation, Worm Wake, Abilities. Items include Grain glint, Sand bounce, Wind ripples, Trench depth, Sand refill, Trench wall, Sand plume, Ability light, Ability spray, Spice depth, SSR (crystal), Cool shadow, Dust density, Rider. Keys stay unchanged.

## Preset table

| Key | low | medium | high |
| --- | --- | --- | --- |
| resolutionScale | 0.65 | 0.85 | 1.0 |
| deformResolution | 512 | 1024 | 2048 |
| taa | false | true | true |
| ssr | false | false | true |
| dof | false | false | true |
| bloom | true | true | true |
| bloomStrength | 0.20 | 0.26 | 0.30 |
| grain | false | true | true |
| grainStrength | 0.02 | 0.02 | 0.022 |
| sharpen | true | true | true |
| sharpenStrength | 0.70 | 0.60 | 0.45 |
| exposure | 0.15 | 0.15 | 0.15 |
| contrast | 1.10 | 1.10 | 1.10 |
| wakeSpray | 0.45 | 0.80 | 1.20 |
| spellSpray | 0.45 | 0.80 | 1.20 |
| spellLight | 0.80 | 1.00 | 1.15 |
| glintIntensity | 0.22 | 0.42 | 0.60 |
| detailNormalStrength | 0.60 | 1.00 | 1.15 |
| sastrugiStrength | 0.60 | 1.00 | 1.10 |
| showLightShafts | false | true | true |
| shaftStrength | 0.15 | 0.30 | 0.40 |
| streakStrength | 0.60 | 1.00 | 1.00 |

Reasoning, short form:

- Resolution scale carries the biggest frame saving, so low renders at 0.65 with stronger sharpening, medium at 0.85 with TAA, high at native 1.0.
- SSR and depth of field run full screen passes, so they sit at high only. Bloom stays on at every tier because spice glow carries the look and its downsample chain costs little.
- Spray density, grain glint, detail normals and ripple strength scale particle counts and shading cost per tier.
- Exposure and contrast hold equal across tiers, keeping one warm desert look at every quality level.

## Warm desert defaults

| Key | Old snow value | New desert value | Why |
| --- | --- | --- | --- |
| sunElevation | 13.0 | 17.0 | Dune faces keep shape, shadows still rake long |
| sunIntensity | 4.2 | 4.6 | Sand reflects less than snow |
| sunTempWarm | 1.0 | 0.95 | Warmth stays, orange clipping eases |
| ambientIntensity | 1.0 | 1.05 | Warm bounce fills shadow sides |
| ambientBlue | 1.0 | 0.55 | Cool shadow shift softened for sand |
| fogDensity | 0.0072 | 0.0088 | Dustier haze |
| fogHeightFalloff | 0.045 | 0.04 | Haze layer sits a little taller |
| fogStart | 24 | 32 | Near dunes stay crisp, far field melts warm |
| aerialStrength | 1.0 | 1.1 | Stronger warm distance fade |
| glintIntensity | 0.55 | 0.42 | Grain sparkle, gentler than snow glint |
| sssStrength | 1.0 | 0.9 | Warm sand bounce |
| exposure | 0.105 | 0.15 | About half a stop up for darker sand albedo |
| contrast | 1.14 | 1.10 | Softer shoulder on lit dune faces |
| bloomStrength | 0.22 | 0.26 | Spice glow reads stronger |
| grainStrength | 0.022 | 0.02 | Slightly cleaner film finish |
| sharpenStrength | 0.55 | 0.60 | Compensates the 0.85 medium render scale |

## Boot wiring for the CEO

The title screen stores the pick in localStorage key `sandworm-quality` and `window.__SANDWORM_QUALITY`. Call this at the very start of boot in main.js, before engine, terrain, deformation and post chain construction:

```js
import { applyPreset } from "./core/settings.js";
applyPreset(window.__SANDWORM_QUALITY || localStorage.getItem("sandworm-quality") || "medium");
```

Early application matters. `deformResolution` is read once when the deformation system is constructed (`src/terrain/deformation.js`), so a later switch changes the stored value while the trench buffer keeps its boot size. `resolutionScale` has a live listener in main.js, so later switches rescale hardware scaling right away. Post toggles, spray density and glint are sampled per frame and follow a switch on the next frame.

## Checks run

- `node --check src/core/settings.js` passes.
- Node import test: 55 `S` keys, zero original keys missing, default preset `"medium"`, every SCHEMA key exists in `S`, medium preset matches `S` defaults with zero mismatches, all three presets share one key set.
- Preset switching test with an `onChange` subscriber on resolutionScale, deformResolution, preset, taa, wakeSpray: low fired all five with the new values, high fired all five, medium fired the four that changed. `applyPreset("ultra")` and `applyPreset(undefined)` returned `false` and left the preset at medium.
- Text sweep: zero em dashes in settings.js. Remaining snow era words appear only inside key names (`sastrugiStrength`, `showSpells`, `spellLight`, `spellSpray`, `waterDepthTint`), which stay for API stability. All visible labels read sand and abilities.

## Risks and requests for the CEO

1. Overlay preset buttons in `src/ui/overlay.js` still read `["ultra", "high", "balanced"]`. Employee 19 owns that file. The buttons need `["low", "medium", "high"]`, otherwise the ultra and balanced buttons call `applyPreset` with unknown names and do nothing.
2. Boot call placement: apply the preset before scene systems are built, per the snippet above, so `deformResolution` sizes the trench buffer at the chosen tier.
3. Exposure 0.15 is tuned by reasoning about sand albedo versus snow. A visual pass after the sand shader lands may want a small nudge, one slider step at a time.
4. Live preset switching mid game keeps the boot deformResolution. Supporting a live trench buffer rebuild belongs with the deformation owner if the CEO wants it later.
