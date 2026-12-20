# Dept F6 quality presets QA

Scope: pristine `~/workspace/snowflow-reference/src/core/settings.js`,
current `src/core/settings.js`, and the preset consumers in `index.html`,
`src/main.js`, `src/ui/overlay.js`, `src/core/loading.js`,
`src/render/shadows.js`, `src/terrain/deformation.js`,
`src/post/postChain.js`, and `src/vfx/particles.js`. Read only apart from
this note. No code or default was changed for this plan.

## Verdict

Keep the shipped defaults exactly as they are. The `S` defaults already
equal the Medium preset value for value, Medium is the boot fallback, and
the three presets already share one full key set. The plan below freezes
that anchor and treats every other tier as a delta over it. Any future
desert retune of sun, fog, exposure, or sand values stays a separate
reviewed change. It never rides inside preset work.

## What pristine did, and what to keep from it

Pristine settings booted at the top tier: `preset: "ultra"`,
`resolutionScale: 1.0`, `deformResolution: 2048`, with `ssr` and `dof` on.
Its preset table moved only four keys:

```js
ultra: {},
high: { deformResolution: 2048, resolutionScale: 1.0, ssr: true, dof: true },
balanced: { deformResolution: 1024, resolutionScale: 0.85, ssr: false, dof: false }
```

Two lessons carry over. First, a preset is a cost knob: pristine presets
never touched sun, exposure, fog, ambient, or tonemap, so every tier showed
the same light. Second, the empty `ultra` entry was a restore flaw. Going
balanced then ultra left scale at 0.85 with `ssr` and `dof` off while the
label said ultra, verified by importing the pristine module in Node.

Current Medium inherits the pristine balanced values for those four keys:
scale 0.85, deform 1024, `ssr` off, `dof` off. Current High restores the
pristine top values for them: scale 1.0, deform 2048, `ssr` on, `dof` on.
The naming and the boot tier changed by design, since company rule 8 sets
Low, Medium, High with Medium as default. Do not rename tiers back to
ultra and balanced. Saved picks under `sandworm-quality`, the overlay
buttons, the loading Low escape, and the mote count branch in
`particles.js` all key off the current three names.

## Current preset table, core keys

| Key | Low | Medium (default) | High |
|---|---|---|---|
| resolutionScale | 0.65 | 0.85 | 1.0 |
| deformResolution | 512 | 1024 | 2048 |
| shadowResolution | 1024 | 2048 | 2048 |
| shadowFarResolution | 512 | 1024 | 2048 |
| shadowDistance | 0.7 | 1.0 | 1.1 |
| taa | off | on | on |
| ssr | off | off | on |
| dof | off | off | on |
| grain | off | on | on |
| showLightShafts | off | on | on |
| wakeSpray / spellSpray | 0.45 | 0.8 | 1.2 |
| exposure / contrast | 0.15 / 1.10 | 0.15 / 1.10 | 0.15 / 1.10 |

Each preset lists the same 25 keys. The remaining keys scale bloom,
sharpen, spell light, glint, detail normals, wind ripples, shaft amount,
and streak amount. Exposure and contrast stay pinned at every tier, and no
preset carries a sun, fog, ambient, or tonemap key. That keeps the warm
desert light identical across tiers, which follows the pristine rule.

## QA checks already run

Node import checks against the current module, read only:

- `S` against Medium: zero mismatches across all 25 preset keys.
- Key symmetry: Low, Medium, and High list identical key sets, with no
  missing or extra keys.
- Restore: Low then Medium, High then Medium, and Medium then Low then
  High then Medium all return every preset key to the Medium value. The
  pristine restore flaw is fixed.
- Unknown names: `applyPreset("ultra")`, empty string, and null all return
  false and leave settings untouched. Case and surrounding space are
  normalised, so `" HIGH "` applies High.
- Title picker in `index.html` validates against low, medium, high, falls
  back to medium on a missing or invalid stored pick, writes
  `window.__SANDWORM_QUALITY` before the module loads, and saves the pick
  to localStorage under `sandworm-quality`.
- Boot order in `src/main.js`: `applyPreset` runs before the engine,
  shadows, depth pass, terrain, deformation, and post chain are built.
  `applyScale()` also runs unconditionally at boot, then follows
  `resolutionScale` through `onChange`. That second part matters because
  `set()` returns early on an unchanged value, so applying Medium at boot
  fires no change event and nothing may depend on one.

## Live switch matrix

| Key group | Overlay switch behaviour |
|---|---|
| resolutionScale | Live, through the `onChange` hardware scaling listener |
| shadowResolution, shadowFarResolution | Live, cascade targets resize in place, per cascade texel travels in `cascadeParams.z` |
| shadowDistance | Live, splits are rewritten in `shadows.update()` each frame |
| taa, ssr, dof, bloom, grain, sharpen, shafts, streaks | Live, sampled by the post chain each frame |
| spray, spell light, glint, detail, ripples | Live, sampled by their systems each frame |
| mote target | Live, keyed off `S.preset` name in `particles.js` |
| deformResolution | Boot only, read once when `DeformationField` is constructed |

The one caveat: switching preset in the F1 overlay changes the stored
`deformResolution` number while the trench buffer keeps its boot size
until reload. The title screen already says a change made while loading
applies on the next load, and the README tells players to drop a preset
and reload. The overlay hint does not say this yet. Plan item one for any
future overlay edit: add one plain line to the preset hint stating that
trench detail size applies on reload. Until then, QA must never claim a
live overlay switch fully applied a tier.

A second small caveat: after a preset tap, dragging any slider fine tunes
over it while the preset button stays lit, because `_syncPresets()` checks
only `S.preset`. The lit button means last preset applied. Accept that
wording for now, or add a custom state later as its own change. Either way,
defaults stay untouched.

## Preset plan, defaults kept

1. Freeze the anchor. `S` defaults stay byte for byte as shipped, equal to
   Medium. No preset edit may move a default to make a tier work.
2. Keep one symmetric key set. Every preset lists every cost key, so
   switching up restores what switching down lowered. Adding a cost key to
   one tier means adding it to all three in the same change, with the
   Medium value equal to the `S` default.
3. Keep light out of presets. Sun, fog, ambient, tonemap, and the pinned
   exposure and contrast values stay as they are. Tiers differ in cost and
   sharpness. They never differ in light.
4. Keep boot order and fallback. Stored pick first, `applyPreset` second,
   engine sized systems after. Invalid or missing picks fall back to
   Medium, and the stored value heals on the next title screen choice.
5. Keep the reload truth visible. Title note, README reload advice, and
   the loading Low quality escape all stay. Add the overlay reload line
   for trench detail size when overlay work is next approved.
6. Add a small preset check script when code work is next approved. It
   imports `settings.js` in Node and asserts the checks above: Medium
   equals `S`, key sets match, restore cycles return to Medium, unknown
   names no-op. That turns this note into a repeatable gate.

## Manual QA pass for a real GPU

The VM has no WebGPU adapter, so frame cost stays an honest estimate here.
On a desktop Chrome or Edge machine with hardware acceleration on:

1. Fresh load per tier from the title picker. Confirm the debug panel
   preset line, render scale feel, and trench detail match the tier.
2. Same ride line each tier. Check worm self-shadow and trench walls at
   Medium and High, softer far shadows at Low, and no shadow flood in the
   shadow and cascades debug views.
3. Confirm tier signatures: TAA, grain, and shafts off at Low; SSR and
   depth of field only at High; exposure and dune colour unchanged across
   all three.
4. Overlay switch Low to High to Medium in one session. Confirm scale,
   shadows, and post respond live, then reload and confirm trench detail
   size follows the saved tier.
5. Record overlay frame and GPU numbers per tier on the same machine.
   Medium should stay playable on a mid range GPU. If a tier feels slow,
   the player path is drop one preset and reload.
