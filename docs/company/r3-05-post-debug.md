# R3-05 Post chain debug audit (auditor B)

Symptom: live scene near-black with a faint vignette, HUD fine.
Scope: `src/post/postChain.js` and `src/shaders/post/*.wgsl` diffed against
`~/workspace/snowflow-reference`, plus the settings values the chain reads.
Read-only audit, no game code changed.

## Verdict up front

The prime bug class is not present. Every WGSL uniform declared in the post
shaders is in the JS pass uniform list and is set in that pass `onApply`.
That includes all four new or suspect names: `warmGrade`, `aspect`, `invRes`
(composite) and `exposure` (bloom downsample). The tonemap maths, run at the
default settings, turns the design lit-sand radiance into a bright frame.
Nothing in the post chain can multiply a healthy frame down to near-black.
The frame arriving at the composite is already near zero, or the composite
input texture is. Ranked suspects below.

## Ranked suspects

### 1. Scene radiance into the chain is near zero (upstream of post)

Evidence from the composite maths at defaults (`exposure` 0.15 at
`src/core/settings.js:119`, `contrast` 1.10 at line 120, AgX mode):

| scene radiance in | after exposure + contrast | final sRGB code |
|---|---|---|
| 4.0 (design lit sand, exposed red near 0.6 per postChain.js:427) | 0.677 | 187 |
| 1.0 | 0.147 | 118 |
| 0.25 | 0.032 | 53 |
| 0.10 | 0.012 | 22 |
| 0.05 | 0.006 | 7 |
| 0.01 | 0.001 | 0 |

Near-black with a faint vignette means composite input radiance at or below
about 0.05, roughly 80x under design. No post multiplier can do that:

- `c *= uniforms.exposure` (tonemap.fragment.wgsl:231) with exposure set from
  `S.exposure` (postChain.js:338), default 0.15, and every preset also 0.15
  (settings.js:274, 301, 328). Reference default is 0.105, so Dune is
  brighter, not darker.
- Warm white balance (tonemap:261) is `vec3f(1.06, 1.0, 0.90)` scaled by
  `warmGrade` 0.95 (`S.sunTempWarm`, settings.js:46, wired at
  postChain.js:349). It cannot darken.
- Split tone (tonemap:301 to 311) multipliers all sit within 0.90 to 1.05.
- Contrast about middle grey (tonemap:267) at 1.10 moves 0.6 exposed to
  0.677. It lifts the design value.
- Vignette (tonemap:322 to 327): `vigAmt` is (0.32 + speed term) x 1.3, about
  0.42 at rest. Centre factor is exactly 1.0, corner factor is 0.87/0.82/0.79
  in RGB. A vignette that is only faintly visible on a near-black frame is
  modulating grain and the print lift, not eating a bright scene. The lift
  itself (tonemap:336) adds about 0.01 after encode, which matches a
  near-black floor with visible structure.

So look upstream: sun intensity and direction, sky radiance, terrain and worm
shading output. That is outside this audit lane, but the numbers say the
darkness is baked in before `textureSampler` is sampled at tonemap:175.

### 2. Composite input texture black: history[k] never written

The composite does not read the scene directly. It reads the dof pass output,
and dof reads `history[this._k]` as `sceneTex` (postChain.js:333). BloomA
also reads `history[this._k]` (postChain.js:301). History is written by the
taa pass through the forced output texture on shafts
(postChain.js:464, `_k` flipped at line 463).

If that write stops landing (private `_forcedOutputTexture` API, a resize
race, a size mismatch after a hardware scaling change), dof, bloom and the
composite all read black while shafts, grain, lift and vignette still draw.
That reproduces the symptom exactly, including HUD fine, since HUD is DOM.

Against it: the mechanism is byte-identical to the reference (same forced
texture, same flip, same history sizing at postChain.js:150 and resize at
line 195), and Babylon version matches the reference (`^9.18.0` both).
Toggling taa off in settings does not test this, because the resolve result
still reaches dof only through history. Test instead: read back one pixel of
`history[k]` and of the dof output on the live build, or watch the first two
frames after `resetHistory()`. While `historyValid < 0.5` the resolve returns
the current frame untouched (taa.fragment.wgsl:106), so a bright flash on
frame one that dies by frame three convicts the history write. A frame that
is black from frame one convicts suspect 1.

### 3. Runtime exposure is not the default

Cheap to check, so check it early even though the code is clean. The debug
panel prints live `S.exposure` (src/game/debug.js:145). If it reads near
0.002 instead of 0.15, the frame dies at tonemap:231 and bloom dies with it,
since bloomA and bloomB now take the same `S.exposure` (postChain.js:300 and
310). Nothing in settings.js or the presets sets a value like that, so this
would be a live overlay slider or persisted state, not code.

### 4. New uniforms unset: exonerated, with the failure shapes noted

Full three-way check, declared vs JS list vs onApply setter:

| pass | WGSL uniforms | JS list | set in onApply |
|---|---|---|---|
| ssr | projInfo, invRes, enabled, strength (ssr:32-35) | postChain:156 | 253-256 |
| taa | prevViewProj, invView, projInfo, invRes, jitterNdc, historyValid, enabled, feedback (taa:35-47) | 158-160 | 261-268 |
| shafts | sunUV, sunOnScreen, sunColor, enabled, strength, aspect (shafts:30-39) | 162-163 | 274-281 |
| bloomA/B | srcTexel, prefilter, curve, exposure (bloomDown:40-47) | 165-170 | 294-300, 307-310 |
| bloomC | srcTexel (bloomBlur:19) | 171 | 321 |
| dof | invRes, enabled, focusDist, maxCoc (dof:33-38) | 173-174 | 325-332 |
| composite | exposure, contrast, mode, grainAmount, time, vignette, speedStreak, bloomAmount, shaftAmount, warmGrade, aspect, invRes (tonemap:46-62) | 176-179 | 338-359 |
| sharpen | invRes, amount (sharpen:21-22) | 181 | 366-367 |

Samplers also line up: every `var x: texture_2d<f32>` has its name in the
sampler list and a `setTexture` or `setTextureFromPostProcessOutput` call.
Declaration order and JS list order agree on every pass, so there is no
uniform buffer layout shuffle to suspect.

Even if one of the new three arrived as zero, the frame would not go black:

- `warmGrade` 0 is exactly neutral by construction (tonemap:261, 301, and
  the lift floor at 336 only drops to 0.35 scale).
- `aspect` 0 only reshapes the radius used for streaks, chromatic edge and
  vignette (tonemap:183-186). Scene colour is untouched.
- `invRes` 0 is the one dangerous zero: grain computes
  `px = input.vUV / uniforms.invRes` (tonemap:350), and a NaN grain term
  added at line 360 would poison the whole frame to black. It is set from
  `this._invRes` (postChain:357), refreshed every `update()` at line 401,
  and initialised to (1, 1) at line 144, so even a render before the first
  update gets finite grain. Only a setter failure inside Babylon could zero
  it, and the same `setVector2("invRes", ...)` pattern already works in ssr,
  taa, dof and sharpen, all inherited from the reference.
- Bloom `exposure` 0 would zero the bright pass only (bloomDown:127).
  Bloom is additive in the composite (tonemap:240), so losing it cannot
  darken the scene.

### 5. TAA history dragging the frame to black: exonerated

`taa.fragment.wgsl` is byte-identical to the reference. A black history
cannot pull the resolve down: history is variance-clipped to the current
frame neighbourhood before blending (`hist = clamp(raw, lo, hi)`,
taa:155), so black history clips up to the neighbourhood floor. Feedback
0.90 (postChain:268) with motion and clip fades (taa:165-168) only mixes
toward that clipped value. If the current frame is bright, the resolve stays
bright even with garbage history. History black matters only through
suspect 2, where dof and bloom read the texture directly with no clip.

### 6. Bloom curve: exonerated

New knee at postChain:437-442: threshold 0.95, knee 0.40, curve
(0.95, 0.55, 0.80, 0.625), against reference threshold 3.0, knee 1.4. The
prefilter now applies exposure before the knee (bloomDown:127), which the
reference comment at tonemap assumed but the reference prefilter never did,
so Dune is more correct here. The spice gate (bloomDown:58-63, gain 3.2 at
line 79) and the binomial blur (bloomBlur:29-41, weights sum to 256) are
additive-only paths. Worst case for a wrong curve is missing or milky bloom,
never a black scene.

### 7. Pass order and ratios: exonerated

Order at postChain:186-189 is ssr, taa, shafts, bloomA, bloomB, bloomC, dof,
composite, sharpen, identical to the reference, with identical ratios
(1.0, 1.0, 1.0, 0.25, 0.25, 0.0625, 0.0625, 1.0, 1.0). The odd-looking dof
ratio 0.0625 declares the bloomC output size, not the dof output, per the
table at postChain:12-22. Inherited, working in the reference, unchanged.
Shafts changes (two-layer march, shafts:49-115) write only the shafts
texture, which the composite adds (tonemap:226). Sharpen is byte-identical
to the reference and clamps to the local neighbourhood (sharpen:36-40), so
it cannot darken a flat field. Ssr and dof are byte-identical to the
reference, default off (settings:110-111), and copy through when disabled
(ssr:131-138, dof:102-115).

## What changed vs reference, in one list

- postChain.js: bloom passes gained `exposure` in list and onApply;
  composite gained `warmGrade`, `aspect`, `invRes` in list and onApply;
  vignette reads `S.vignetteStrength ?? 0.32` (was hard 0.22); bloom knee
  3.0/1.4 became 0.95/0.40; bloomC tap spacing 2.0 became 1.7; speed streak
  eased through `_streakShown`. All wired, none darkening.
- tonemap.fragment.wgsl: warm grade, split tone, aspect-correct vignette,
  print lift, pixel-sized grain, chromatic edge. All factors near 1.0 or
  additive, quantified above.
- bloomDown.fragment.wgsl: exposure before knee, spice colour gate.
  Additive path only.
- bloomBlur.fragment.wgsl: 5x5 binomial, energy preserved.
- shafts.fragment.wgsl: two-layer beams. Additive path only.
- taa, ssr, dof, sharpen: byte-identical to reference.

## Live tests that settle it, in order

1. Read the debug panel exposure line. Expect 0.15 and tonemap agx.
2. Set tonemap to none and exposure to max 0.6 in the overlay. Still
   near-black means composite input is near zero, full stop.
3. Watch frame one after a reload or `resetHistory()`. Bright then dying
   convicts the history write (suspect 2). Black from frame one convicts
   upstream radiance (suspect 1).
4. Read back one centre pixel from history[k], the dof output and the ssr
   output. The first black texture in that chain is the crime scene.
5. Grain off in the overlay. If the frame comes back, invRes is reaching the
   shader as zero despite postChain:357, and the hunt moves inside Babylon
   uniform upload for the composite pass only.
