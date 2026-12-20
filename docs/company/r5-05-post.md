# R5-05 Post-processing teach-back

Scope: pristine `src/post/postChain.js`, `src/shaders/post/*` and
`src/shaders/lib/postCommon.wgsl` in `~/workspace/snowflow-reference`, prior
maps `05-post.md`, `r2-05-post.md`, `r3-05-post-debug.md`, plus the sky pair
`src/render/sky.js` and `src/shaders/sky.fragment.wgsl`. Study only. No game
code changed in this round.

## 1. Chain order, taught back

Nine passes, attached in this order in the constructor and in `this.passes`:

`ssr -> taa -> shafts -> bloomA -> bloomB -> bloomC -> dof -> composite
(tonemap) -> sharpen -> swapchain`

The Babylon rule that makes the code read backwards: pass *i* renders into
pass *i+1*'s texture, so the `size` ratio declared on a pass sets the
resolution the *previous* pass renders at. Declared ratios are
`1.0, 1.0, 1.0, 0.25, 0.25, 0.0625, 0.0625, 1.0, 1.0`, which produce:

| pass | renders at | reads | writes into |
|---|---|---|---|
| ssr | full | scene, depth (mask in `g.g`) | taa texture |
| taa | full | ssr result, `history[1-k]`, depth | `history[k]`, forced |
| shafts | 1/4 | depth only | bloomA texture |
| bloomA | 1/4 | `history[k]` bright pass, explicit `sourceTex` | bloomB texture |
| bloomB | 1/16 | bloomA output, explicit `sourceTex` | bloomC texture |
| bloomC | 1/16 | bloomB result via chain input, tent blur | dof texture |
| dof | full | `history[k]` as `sceneTex`, depth | composite texture |
| composite | full | dof result, `bloomNear`, `bloomFar`, `shaftsTex` | sharpen texture |
| sharpen | full | composite result | swapchain, 8-bit |

Three consequences worth memorising:

1. The odd ratios belong to the pass before. `bloomA` at 0.25 makes *shafts*
   quarter resolution. `dof` at 0.0625 makes *bloomC* sixteenth resolution,
   while dof itself renders full because `composite` declares 1.0. Anyone
   "fixing" the dof ratio to 1.0 silently makes bloomC full resolution.
2. The forced output is the keystone. Each `update()` flips `_k` and sets
   `this.shafts._forcedOutputTexture = this.history[this._k].renderTarget`.
   Because taa renders into shafts' texture, the temporal resolve lands in a
   persistent full-resolution history texture the class owns. That is how
   bloomA and dof can still read the resolved scene after the chain has
   dropped to bloom resolutions, and why two history textures alternate: a
   pass may not sample the target it writes. Taa reads `history[1-k]`, writes
   `history[k]` through the forced texture, bloomA and dof read `history[k]`.
3. Shafts never reads the scene. It marches depth toward `sunUV` and writes
   `sunColor * v` into its own quarter-resolution texture. The composite
   samples that texture back through `setTextureFromPostProcessOutput`.
   Same pattern for `bloomNear` (bloomA output) and `bloomFar` (bloomC
   output). Explicit sampler bindings exist exactly where the chain input is
   the wrong texture or the wrong resolution.

Every pass stays attached forever. Toggling a setting flips an `enabled`
uniform and the shader early-outs into a copy. Detaching a pass would
reshuffle every downstream render target mid-frame. Ssr, taa and dof copy
through when off; bloom and shafts zero out through `bloomAmount` and
`shaftAmount` in the composite; grain and sharpen zero through their amounts.

Jitter belongs to this class too. `update()` recomputes the unjittered
view-projection for next frame reprojection, writes a Halton(2,3) subpixel
offset into projection elements `m[8]` and `m[9]`, then freezes the
projection so the depth prepass and beauty pass share one jittered matrix.
`endFrame()` latches `_prevViewProj` and ramps `historyValid` by 0.5 per
frame, so history is trusted only from frame three. Resize invalidates it.

Inside the composite, order is also load-bearing: radial smear on scene
radiance, shafts added in scene radiance, `c *= exposure`, bloom added,
speed strands added in exposed linear, contrast about middle grey in linear,
tone curve, vignette in display-linear, sRGB encode, grain last. Each step
is defined relative to the previous one. Moving grain before the encode
makes it vanish in shadows. Moving contrast after the curve clips instead
of pushing into the shoulder.

## 2. Exposure and tonemap values that carry weight

Pristine defaults in `src/core/settings.js`: `exposure 0.105`,
`contrast 1.14`, `tonemap "agx"`, `bloomStrength 0.22`,
`grainStrength 0.022`, `sharpenStrength 0.55`, `shaftStrength 0.30`.
Vignette is hardcoded `0.22` in the composite `onApply`. There is no
vignette setting in the pristine tree.

- Exposure 0.105 is measured against sunlit snow near 12 in linear radiance.
  12 x 0.105 = 1.26 exposed. Contrast about the 0.18 pivot,
  `0.18 * pow(c / 0.18, 1.14)`, takes 1.26 to about 1.65. AgX maps that to
  roughly 0.85 before the output matrix, so lit slopes keep gradation
  instead of flattening to white. Raise exposure and the whole field slides
  into the shoulder where slope collapses. That is the single most
  load-bearing number in the chain.
- The 0.18 pivot means middle grey is invariant under contrast. Contrast
  above 1 darkens everything under 0.18 exposed and lifts everything over
  it. It is a slope control, never a brightness control.
- AgX range: `MIN_EV -12.47393`, `MAX_EV 4.026069`, a 16.5 stop window.
  `agxLook(v, 1.14)` restores saturation AgX removes. The
  `pow(AGX_OUT * v, 2.2)` step is mandatory: the AgX polynomial emits
  display-encoded values, and skipping the 2.2 power double-encodes the
  frame into a flat milky lift. ACES and none modes skip it because they
  already emit display-linear.
- Mode wiring: `TONEMAP_MODES = { agx: 0, aces: 1, none: 2 }`, shader
  branches at `mode < 0.5` and `mode < 1.5`. Unknown strings fall back to 0
  through `?? 0`, so a typo in settings silently selects AgX.
- Bloom knee: threshold 3.0, knee 1.4, curve `(3.0, 1.6, 2.8, 0.1786)`,
  soft ramp starting at 1.6. Composite mix is `near * 0.35 + far * 0.65`
  times `bloomAmount`. The wide level dominates on purpose: tight halos on
  a bright field read as artefacts, wide halos read as glare in air.
- Units trap, confirmed in pristine code: the tonemap comment claims bloom
  is thresholded in exposed units and the postChain comment calls the 3.0
  threshold exposed. The pristine `bloomDown` shader has no exposure
  uniform and thresholds `history[k]` in raw scene radiance. The comments
  describe the intended design, the code thresholds scene units. Prior
  rounds fixed this by adding an `exposure` uniform to bloomDown and
  retuning the knee to 0.95 exposed. Any re-application must change the
  uniform wiring and the knee together, in one diff, or bloom energy jumps
  by roughly the exposure factor.
- Shafts: `shaftAmount` is binary 1 or 0 in the composite. Real strength
  lives in the shafts shader through `S.shaftStrength` 0.30, 24 steps,
  reach 0.82, decay 0.955, squared accumulation. Shaft radiance is
  `sunRadiance * v` in scene units, added before exposure, so exposure
  scales shafts and scene together.
- Grain 0.022 after encode is plus or minus 0.011 code values. Vignette
  0.22 leaves the centre at exactly 1.0 and corners near 0.78. Sharpen
  amount 0.55 becomes `k = 0.176` in shader, clamped to the local 3x3
  neighbourhood, on 8-bit display values. All three are finishing touches
  with bounded effect. None can darken a frame.

## 3. Uniform wiring rules

Every uniform lives in three places, and all three must agree:

1. WGSL declaration: `uniform name: f32;` (or `vec2f`, `vec3f`, `vec4f`,
   `mat4x4f`) in the fragment shader.
2. JS name list: the `uniforms` array passed to `this._pass(...)` in the
   constructor. Samplers go in the separate `samplers` array.
3. Setter: `e.setFloat`, `setVector2`, `setFloat2`, `setFloat4`,
   `setColor3`, `setMatrix`, `setTexture` or
   `setTextureFromPostProcessOutput` inside that pass `onApply`.

Rules that follow from the pristine code:

- `textureSampler` is implicit. Babylon binds the chain input to it. It is
  declared in shaders, never listed in JS. Every other texture needs the
  sampler pair `var x: texture_2d<f32>; var xSampler: sampler;` in WGSL,
  the name `x` in the JS sampler list, and a setter in `onApply`.
- Keep declaration order and JS list order identical. Prior audit confirmed
  they agree on every pass. A new uniform goes at the end of both lists so
  the existing layout never shuffles.
- `onApply` closures read `this.*` and `S.*` live each frame. Settings
  toggles and sliders therefore apply next frame with no rebuild. Values
  computed in `update()` (sun UV, bloom curve, jitter, invRes, matrices)
  must be refreshed there, before `scene.render()`, because `onApply` only
  forwards them.
- Shader registry names keep the `snow` prefix (`snowTonemap`,
  `snowPostCommon` include). Renaming is a coordinated cross-owner change,
  never a drive-by.
- Half float everywhere until sharpen. Sharpen is the only 8-bit pass
  because it works on display-encoded values. Dropping history or composite
  to 8-bit would band the sky and crush the TAA accumulation.
- Zero is the failure shape to design for. A new uniform that arrives as 0
  should degrade to neutral: `warmGrade` 0 is neutral, `enabled` 0 copies
  through, `bloomAmount` 0 adds nothing. The dangerous zero is a divisor.
  Prior round added `invRes` to the composite and grain divides by it, so
  `invRes` is initialised to (1, 1) and refreshed in `update()` every
  frame. Any future uniform used as a divisor needs the same treatment.

## 4. Sky pair cross-check

Post consumes exactly two things from sky: `sky.sunDir` and
`sky.sunRadiance`. It never reads `sky.sunColor`.

- `sunDir` is the unit vector toward the sun, rebuilt in
  `syncFromSettings()` from azimuth and elevation. Post projects
  `cam.position + sunDir * 2000` through the unjittered view-projection to
  get `sunUV`, and gates shafts with `dot(sunDir, camForward) > 0.05`
  because the projection mirrors points behind the camera. The shafts
  shader adds its own radial falloff, `1 - smoothstep(0.03, 0.68, d)`, so
  shafts fade before the sun leaves frame and the binary gate never pops.
- `sunRadiance` is direct solar irradiance in the same units the sky LUT
  stores radiance: transmittance per channel times
  `sunIntensity * SUN_SCALE_BASE` where `SUN_SCALE_BASE = 5.5`. Post copies
  it into `_sunColor` each `update()` and the shafts shader multiplies by
  the march result. Shafts therefore sit on the same radiometric scale as
  the terrain and sky, and exposure treats them identically. Correct.
- `sunColor` is the normalised hue, used by the sky shader for the solar
  disc and aureole (`sunColor * sunIntensity * 42.0 * limb`). Post using
  radiance instead of hue is deliberate. Swapping in `sunColor` would make
  shafts roughly `sunScale` times too dim and break the exposure balance.
- Warmth already lives in the sky. `S.sunTempWarm` scales the Rayleigh
  optical depth in `syncFromSettings()`, so a warmer slider reddens the
  beam, the LUT, the SH ambient and the shafts together. Prior sky work
  computed sun colour near (1.00, 0.78, 0.40) and radiance near
  (16.1, 12.5, 6.5) at 13 degrees and intensity 4.2. Current Dune settings
  run 17 degrees, intensity 4.6, warmth 0.95, so those exact numbers have
  moved, the direction has not. A warm grade in post stacks on top of an
  already warm sun. That stacking is the main taste risk, handled in
  section 6 by keeping the grade mild and on the same slider.

## 5. Black-scene verdict versus a broken tree

Verdict: the pristine post chain cannot turn a healthy frame near-black,
and neither can the prior Dune variant audited in r3-05. If the tree is
broken and the scene renders black, post is the wrong place to compensate.
Raising exposure to fight an upstream radiance failure would blow out the
frame the moment upstream is fixed.

Why post is exonerated, multiplier by multiplier:

- Exposure 0.105 pristine, 0.15 in Dune settings, both far from the near
  0.002 that would be needed to crush design radiance to black. Presets
  all carry 0.15. Only a live overlay slider or persisted state could set
  a killing value, and the debug panel prints live `S.exposure`.
- Contrast pivots on 0.18 and lifts design values. Vignette centre factor
  is 1.0, corners stay above 0.78 pristine. Grain is plus or minus 0.011.
  Sharpen clamps to the neighbourhood range, so a flat bright field passes
  unchanged. Bloom and shafts are additive. Ssr mixes toward a reflection
  with weight clamped 0 to 1. Dof gathers scene samples and divides by the
  weight sum. Taa variance-clips history to the current neighbourhood, so
  even black history clips up to the neighbourhood floor and cannot drag
  a bright frame down.
- The two post-side failure shapes that could produce black are narrow:
  the forced history write stops landing, so dof and bloom read a black
  `history[k]` while grain, vignette and lift still draw; or a divisor
  uniform such as composite `invRes` arrives as 0 and NaN grain poisons
  the frame. Both were checked in r3-05: wiring is complete on every pass,
  the forced texture mechanism is byte-identical to pristine, Babylon
  version matches, `invRes` is set every frame and initialised finite.

So a near-black frame with faint vignette and fine HUD means radiance
arriving at the composite is near zero, or the history texture is. Ranked
live tests, unchanged from r3-05: read live exposure in the debug panel;
set tonemap none and exposure max, still black convicts the input; watch
frame one after reload, bright then dying convicts the history write,
black from frame one convicts upstream radiance; read back one centre
pixel from `history[k]`, dof output and ssr output; toggle grain off to
test the NaN path. Fix upstream first. Grade second.

## 6. Safe warm-grade diff for a later step

Staged so each step is reversible and neutral at zero. Land only after the
tree renders a healthy bright frame and a ride POV screenshot exists.

Stage A, white balance only, two files:

- `tonemap.fragment.wgsl`: declare `uniform warmGrade: f32;` after
  `shaftAmount`. After the bloom add and speed strands, before contrast:
  `c *= mix(vec3f(1.0), vec3f(1.05, 1.0, 0.92), uniforms.warmGrade);`
  Milder than the prior 1.06 / 0.90 because the sky pair already warms the
  beam. Scene, shafts, bloom and dust grade together. At 0 the frame is
  bit-identical to pristine.
- `postChain.js`: append `"warmGrade"` to the composite uniform list and
  `e.setFloat("warmGrade", S.sunTempWarm);` in composite `onApply`. One
  slider then cools sun, sky, shafts and grade together, which is the
  first knob if the frame reads too orange.
- Speed strand colour `(0.88, 0.94, 1.06)` to `(1.05, 0.88, 0.66)` at
  0.14 energy can ride in the same diff. It is gated on speed and touches
  nothing at rest.

Stage B, only if Stage A screenshots read flat: split tone after the tone
curve, multiplicative so black stays black, shadow weight `(1-l)^2` toward
(1.05, 0.99, 0.90), highlight weight `l^2` toward (1.03, 1.0, 0.94), both
scaled by `warmGrade`. AgX saturation 1.14 to 1.16 in the same stage, one
variable at a time if time allows.

Explicitly out of the warm-grade diff: exposure, contrast, bloom knee,
bloom exposure uniform, vignette strength, grain weighting, pass order,
ratios, registry names. Each of those changes brightness or energy, and
mixing them into a colour diff makes the screenshot impossible to judge.
Bloom units fix and spice gate stay their own diff with their own numeric
check, per prior rounds.

Verification for the later step: three-place uniform grep for `warmGrade`,
`node --check src/post/postChain.js`, screenshot toward the sun and away
from it at warmth 0 and 0.95, confirm horizon glow stays soft, corners
warm without mud, and warmth 0 matches the pre-diff frame.
