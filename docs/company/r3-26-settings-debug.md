# R3-26 Settings and shadows debug audit

Scope: `src/core/settings.js`, `src/render/shadows.js`,
`src/shaders/lib/shadowLookup.wgsl`, `src/render/depthPass.js`, diffed against
`~/workspace/snowflow-reference`. Read only. Consumers in `src/main.js`,
`index.html` and `src/shaders/lib/shading.wgsl` were read only to check timing
and direction of effect.

## Verdict

This lane is almost certainly innocent. Every value change in it pushes the
frame brighter or pushes the shadow term toward lit, and the one file that
could silently poison post, `depthPass.js`, is byte identical to the
reference. If the scene is fully black including sky, look elsewhere first.
The ranked list below is ordered least innocent first, with the test that
settles each one.

## Ranked suspects

### 1. Far cascades halved at medium, splits widened (only real shadow change)

Evidence: reference ran all three cascades at 2048 with splits 26/95/330 m.
Ours runs 2048/1024/1024 at medium (`settings.js:289-291`,
`shadows.js` `cascadeSizes()`) with splits 30/105/330 (`shadows.js:41`), and
`shadowLookup.wgsl:44` now takes the per cascade texel from
`cascadeParams.z`, written at `shadows.js:410`.

Why it should not blacken: a bigger texel makes the normal offset larger
(`shadowLookup.wgsl:45`, offset is 1.5 texels), which moves the receiver
toward the lit side and reduces acne. The PCSS penumbra is capped at
`min(24 * texelSize, 1.8 / orthoWidth)` in `shading.wgsl`, and in the far
cascades the metre cap binds first, so the kernel does not even widen. The
wider cascade 0 split coarsens its texel by about 15 percent. All of that
costs edge quality, none of it floods a cascade.

Settling test: fresh load on High. High restores 2048 far cascades
(`settings.js` high preset) and `resolutionScale` 1.0. If High is still
black, shadow map size and render scale are both cleared in one load.
`debugView: "shadow"` and `"cascades"` in the overlay show the term directly.

### 2. Live preset switch resizing cascade targets

Evidence: `shadows.js:162-164` subscribes to the two shadow size keys and
`_applySizes()` (`shadows.js:176`) resizes the render targets in place.
`params.z` only refreshes on the next `shadows.update()`, which runs before
`scene.render()` every frame (`main.js:347`), so at most one frame could
sample with a stale texel, and a stale texel only mis-sizes the offset.

Why it ranks at all: it is the only path where a cascade target changes size
after materials bound it. It cannot explain a black scene from a fresh load,
because at boot the preset applies before `new ShadowSystem` (`main.js:67`
against `main.js:149`), so targets are born at the right size.

Settling test: only relevant if black starts after switching quality in the
overlay mid-session. Switch Low to High and watch one frame.

### 3. resolutionScale 0.85 default and the depth prepass size

Evidence: reference defaulted to ultra at scale 1.0. Ours defaults to medium
at 0.85 (`settings.js:25`), applied through
`engine.setHardwareScalingLevel(1 / S.resolutionScale)` (`main.js:114-116`).
`DepthPass` sizes its target from `getRenderWidth/Height` at construction
and follows `engine.onResizeObservable` after that.

Why it should not blacken: boot order is correct. `applyPreset` runs at
`main.js:67`, `applyScale()` runs unconditionally at `main.js:115`, and
`new DepthPass` happens later at `main.js:155`, so the prepass is born at
the scaled size. The reference balanced preset already shipped 0.85 through
the same code path. The only stale-size risk is a live quality switch, same
caveat as suspect 2, and a stale depth target misaligns TAA and shafts
rather than painting black.

Settling test: the High fresh load from suspect 1 covers this too.

### 4. Vignette raised from 0.22 to 0.32

Evidence: new key `vignetteStrength: 0.32` (`settings.js:122`), consumed at
`postChain.js:346` as `S.vignetteStrength ?? 0.32`. The reference hardcoded
0.22. This darkens frame edges only. It cannot blacken the centre, the sky
or the whole frame. Listed so nobody chases it.

### 5. Dust haze slightly denser

Evidence: `fogDensity` 0.0072 to 0.0088 (`settings.js:53`), `fogStart` 24 to
32, `aerialStrength` 1.0 to 1.1. Near field is untouched and the start moved
further out. Far field tint depends on the fog colour in the sky and shading
lanes, not on these numbers. Cannot produce a black near field.

## Cleared, with evidence

- Exposure and sun went up, not down. Exposure 0.105 to 0.15
  (`settings.js:119`, about half a stop), `sunIntensity` 4.2 to 4.6
  (`settings.js:45`), `sunElevation` 13 to 17 degrees (`settings.js:44`),
  `ambientIntensity` 1.0 to 1.05 (`settings.js:47`), contrast 1.14 down to
  1.10. No preset touches sun or ambient, and exposure is pinned at 0.15 in
  all three presets (verified by importing the module in node: low, medium
  and high all report exposure 0.15).
- Preset values cannot crush anything at any tier. Low turns off TAA, grain
  and shafts and drops spray and glint. Nothing in any preset writes a
  lighting value below the medium default except `spellLight` 0.8 at low,
  which only dims ability lights.
- `applyPreset` timing is right. The title script in `index.html` sets
  `window.__SANDWORM_QUALITY` before the module loads, validates against
  low/medium/high, and defaults anything else to medium. `main.js:67`
  applies it before the engine, sky, shadows, depth pass and post chain
  exist. Unknown names return false and leave settings untouched (verified
  in node: "ultra", "balanced" and garbage all no-op, preset stays medium).
- The `set()` early return is harmless at boot. Medium defaults match the
  medium preset value for value (verified in node, zero mismatches), so
  applying medium fires no `onChange`. Nothing needs the event: scale is
  applied unconditionally and every sized system is constructed after the
  preset and reads `S` directly.
- `shadowLookup.wgsl` changes point toward lit. The only functional diffs
  are the per cascade texel at line 44 and a new early return at line 131
  that forces fully lit past 99 percent of the last split. Outside the
  cascade frustum returns 1.0 (line 83), beyond the last split returns 1.0
  (line 127). The Y-flip convention, receiver plane gradient and bias path
  are untouched.
- Cascade targets clear to white (`shadows.js:137`, clear colour 1,1,1,1),
  so an unwritten or failed cascade reads as lit, not shadowed. A shadow
  flood would need casters writing near depth across the whole map, and the
  only new caster registration in the game is the worm into cascades 0 and 1
  (`worm.js` `registerShadowCaster`, default 2). That file is outside this
  lane, but if the shadow debug view shows a flood, the worm depth material
  is where to look, not the cascade fitter, whose maths is unchanged apart
  from texel size and split scaling.
- `depthPass.js` is byte identical to the reference (md5
  6b0fc27409b8078239fbe699b802a6ee on both sides). No prepass change exists
  in this lane. New prepass casters (worm) register through the same
  unchanged API.
- `shadowDistance` scaling is clamped to 0.4 to 1.5 in `_writeSplits()` and
  low uses 0.7, which only moves the lit boundary closer. It cannot extend
  shadow past the last split.

## Fastest discriminating tests for the parent

1. Fresh load, High quality. Clears shadow sizes, splits reach and render
   scale together if still black.
2. `?safe=1` already in `main.js:70-81` restores reference sun, exposure
   and post values but keeps medium shadow sizes and scale 0.85. If safe
   mode renders and normal mode does not, this lane is fully cleared and
   the delta is in sun, sky or post values. If safe mode is also black,
   suspects 1 and 3 stay alive until test 1 runs.
3. Overlay `debugView` set to "shadow", then "cascades", then "depth". A
   white shadow view with a black beauty pass ends the shadow hunt on the
   spot.
