# R3-03 Shared Shader Includes Debug (Auditor G)

Scope: `src/shaders/lib/shading.wgsl`, `noise.wgsl`, `deform.wgsl`,
`charSkin.wgsl`, `spellLights.wgsl`, diffed against
`~/workspace/snowflow-reference/src/shaders/lib/`, with every caller of every
changed function grepped. Read-only audit. No shader code was changed.

## Headline verdict

These five includes are very unlikely to be the black scene. Four of the five
files are byte identical to the reference. The fifth, `shading.wgsl`, changed
only colour maths inside eight functions, kept every signature byte identical,
added one new helper with a unique name, and every numeric change either
brightens, clamps harder, or is additive. Nothing in the diff can multiply a
lit pixel down to black, and nothing can produce NaN from sane inputs that the
reference version would have survived. If the whole scene is black, look at
the passes, uniforms, textures, or the changed caller shaders and the other
changed libs (atmosphere, terrain, ridge, shadowLookup, wake, water, crystal)
before looking here. One cheap rename test is still worth doing, ranked first
below because it costs one word.

## Ranked findings

### 1. Only suspect worth a test: local variable named `main` in wrapDiffuse

Evidence: `src/shaders/lib/shading.wgsl:87` declares `let main = max(0.0, ...)`
and line 92 returns `main + tail`. This is new in the Dune version. Every
shader in the game names its entry point `fn main(...)`, and Babylon rewrites
that entry point during WGSL processing, so a local that shadows the entry
point name is the one identifier in the diff that sits next to machinery a
plain WGSL parser would not model.

Why it is probably innocent: Babylon's processor searches for the literal
text `fn main` when injecting starting and ending code
(`node_modules/@babylonjs/core/Engines/WebGPU/webgpuShaderProcessorsWGSL.pure.js`,
the two `InjectStartingAndEndingCode` calls), so `let main` does not match
that search. WGSL itself treats `main` as an ordinary identifier, and a local
declaration shadowing a module scope function name is legal. No other file in
either tree declares a variable called `main`, so there is no reference
precedent proving it safe in this exact pipeline either.

Test: rename `main` to `mainTerm` on lines 87 and 92 and reload. If the scene
comes back, this was it. If nothing changes, this file is cleared and the
rename is still worth keeping as hygiene.

### 2. Four of five includes are byte identical to the reference

Evidence: `cmp` reports no difference, and md5 sums match, for:

- `noise.wgsl` (234 lines, md5 bb75ef5377c133df23833820f8fbb507 both trees)
- `deform.wgsl` (74 lines, md5 9e5ad9df01db208f95c1b7bf7e55822e both trees)
- `charSkin.wgsl` (137 lines, md5 5a5a639b5ca06db2bd3fd82ae66da537 both trees)
- `spellLights.wgsl` (169 lines, md5 54cbe4f29daa6e177a33d65a2aed0358 both trees)

So any semantic error inside those four files would also exist in the working
reference. The only way they break the Dune build is through their callers or
include order, which were checked:

- Include order holds everywhere. Every shader that includes `snowShading`
  includes `snowNoise` first (shading needs `hash22` and `PI` from noise).
  Every shader that includes `snowSpellLights` includes `snowShading` first
  (spellLights needs `wrapDiffuse`, `snowSubsurface`, `fresnelSchlick`,
  `distributionGGX`, `visSmithGGXCorrelated`, and `PI`). The six spellLights
  consumers are char, crystal, snow, spray, wake, and water fragment shaders,
  and all six declare the contract uniforms with the exact types the lib
  header demands: `spellLightPos: array<vec4f, 4>`,
  `spellLightCol: array<vec4f, 4>`, `spellLightCount: f32`.
- deform callers (`snow.vertex`, `snow.fragment`, `terrainDepth.vertex`,
  `terrainPrepass.vertex`) pass vec2f, f32, texture, and sampler arguments in
  the declared order. No signature drift is possible since the file is
  identical.
- charSkin callers (`char.vertex`, `charDepth.vertex`, `charPrepass.vertex`,
  `cloth.vertex`, `clothDepth.vertex`, `clothPrepass.vertex`, `fur.vertex`)
  match the declared signatures, including `sampleCloth` returning the
  `ClothSample` struct defined in the same file.
- Duplicate definition scan: expanding every `#include` in every shader from
  the registry map and collecting top level `fn`, `struct`, and `const` names
  found zero duplicates in any assembled shader. `PI` is defined once, in
  noise. The `INV_PI` constants are function local in each caller, so they do
  not collide.

### 3. shading.wgsl: no signature changed, one new function, unique name

Evidence: extracting every `fn` signature from both versions shows identical
name, parameter list, and return type for all 14 reference functions
(distributionGGX, visSmithGGXCorrelated, fresnelSchlick,
fresnelSchlickRough, wrapDiffuse, backScatter, snowSubsurface, glintOctave,
snowGlints, pcssShadow, shIrradiance, blendNormalRNM, normalFromGradient,
luma). The only addition is `sandFresnelRim(N: vec3f, V: vec3f, L: vec3f,
thickness: f32) -> vec3f` at line 62. Grep shows the name occurs exactly twice
in the whole tree: its definition and its single call inside snowSubsurface
at line 166. No duplicate definition, no caller needs updating.

Caller counts for the eight changed functions, grepped across all shaders
outside the lib itself:

- fresnelSchlick: 10 call sites (char, snow, wake, water x2, worm x2,
  crystal x2, spellLights)
- fresnelSchlickRough: 3 (snow, wake, worm)
- wrapDiffuse: 13 (char, fur, snow, spray, wake, water x2, sky, worm,
  crystal, spellLights x3)
- backScatter: 5 (char, fur, water, worm, crystal)
- snowSubsurface: 7 (snow, wake, water x2, sky, crystal, spellLights)
- snowGlints: 4 (snow, wake, water, crystal)
- glintOctave: 0 external, called only by snowGlints
- sandFresnelRim: 0 external, called only by snowSubsurface

Every call site was read. Argument types and order match the unchanged
signatures, including the multiline calls in snow, wake, water, sky, and
crystal fragment shaders. Wrap values passed range from 0.08 to 0.8, all
positive, so the wrapDiffuse denominator `(1 + w) * (1 + w)` is never near
zero. Thickness arguments are literals between 0.25 and 0.45 or clamped
surface values. Radius arguments are literals from 1.0 to 1.5 or
`uniforms.sssRadius`, whose settings range is 0.1 to 3
(`src/core/settings.js:176`).

### 4. No changed function can return black, negative, or NaN where the reference did not

Numeric sweep in Python over the caller input ranges, old against new:

- wrapDiffuse: the new tail is always greater than or equal to zero. Across
  w in {0, 0.08, 0.12, 0.18, 0.28, 0.3, 0.45, 0.62, 0.65, 0.66, 0.72, 0.8} and
  NdotL from -1 to 1, the minimum delta against the reference is exactly 0 and
  the maximum is +0.050 at NdotL = -0.12. Lit face values are unchanged. This
  function only got brighter.
- fresnelSchlick and fresnelSchlickRough: the new clamp fixes a real
  reference hazard. At u = 1.5 the reference fifth power is -0.031, which
  subtracts from f0; the new version returns f0 exactly. At u = -0.5 the
  reference factor is 7.59, the new one is 1.0. Inside u in [0, 1] the curves
  are identical. No caller passes an unclamped dot today except through
  VdotH and NdotV values that are already clamped at the call sites, but the
  clamp removes the failure mode entirely.
- backScatter: the added halo lobe is `pow(c, power * 0.35) * 0.16` with c
  clamped to [0, 1] before either pow, so no negative base, no NaN. Output is
  the reference value plus a positive term, ratio 1.16 at c = 1.
- snowSubsurface: thickness is now clamped to [0, 1] before use, radius goes
  through `sqrt(max(radius, 0.01))` so a negative or zero radius uniform can
  no longer produce NaN inside sqrt, the terminator band adds at most 0.16,
  and the rim adds at most vec3f(0.30, 0.186, 0.09) before light colour and
  strength. All terms are additive with positive weights. The one reduction
  is the 0.7 factor on the back-scatter core, which dims that one lobe by 30
  percent while the band and rim add light back. Net effect is a warmer,
  slightly dimmer core, nowhere near black.
- sandFresnelRim: pure multiplies of clamped dots, no normalize, no division,
  no pow. Returns black only when the view is head on or the sun is fully
  behind the camera, which is the designed gate, and it is only ever added
  inside snowSubsurface, so its black case subtracts nothing.
- glintOctave and snowGlints: threshold, tilt, cell size, sharpness, and gate
  exponents changed, all as positive constants. The grazing gate got softer
  (at NdotV = 0.5 and grazeGate = 0.72 the gate roughly doubles), the sun
  height gate trims less at noon. One comment is wrong: line 195 says sand
  packs more candidate grains, but the threshold change from 0.62 to 0.45
  means fewer cells pass (45 percent instead of 62 percent). That is a
  sparkle density tuning note, not a black scene cause, since glints are
  added on top of finished colour at all four call sites.
- Type check of the new code: every new expression is f32 or vec3f arithmetic
  with scalar splats that WGSL allows, `mix` on f32 and on vec3f with an f32
  factor, `min`, `max`, `clamp`, `abs`, `sqrt`, `pow` with clamped bases. No
  i32 and f32 mixing, no vec2 and vec3 mixing, no matrix misuse. New local
  names (x, x2, graze, rim, backlit, gate, thin, tailT, shaded, tail, c,
  core, halo, thick, bandT, band) are ordinary identifiers, none is a WGSL
  keyword or reserved word, and each is function local so none can collide
  with caller locals after include expansion. The single exception to
  "ordinary" is `main`, covered in finding 1.

### 5. Pre-existing NaN hazards inherited unchanged from the reference

These exist in both trees, so they cannot explain a Dune only regression, but
they are the spots a NaN hunt should instrument if the black is intermittent
or view dependent:

- `snowGlints` line 234: `normalize(V + L)` is undefined when V = -L exactly,
  looking straight into the sun. The reference has the same line. Callers add
  the result scaled by shadow, so a NaN here would poison one term, and TAA
  could smear it. Guard would be normalizing `V + L + vec3f(0.0, 0.001, 0.0)`
  or an early return when `dot(V, L) < -0.999`.
- `skinNormal` in charSkin normalizes the blended direction with no length
  guard, and `sampleCloth` normalizes cross products that degenerate if cloth
  nodes coincide. Identical in the reference.
- `spellLightingSurface` normalizes `V + L` inside the light loop, same
  antipodal case, identical in the reference. The `inverseSqrt(max(dist2,
  1e-8))` next to it is properly guarded.

### 6. Out of scope flag for the snow fragment owner

Not one of the five assigned files, noted because it surfaced during caller
greps: `src/shaders/snow.fragment.wgsl:480` declares `let patch = ...`.
`patch` is on the WGSL reserved word list, unlike `main`. The reference uses
the word only in comments. If a strict Tint or Naga build rejects reserved
identifiers, the terrain fragment shader fails to compile and the ground,
which fills most of the frame, renders black while sky and characters still
draw. That matches a "black scene" report better than anything in the five
includes. Recommend the terrain owner rename it to `patchMask` and retest.
This is a flag, not a verified compile error, since no WGSL validator is
installed on this VM.

## What was checked

- Byte diff and md5 for all five files against the reference.
- Full read of all five Dune files and the shading diff hunk by hunk.
- Signature extraction for every function in both versions of all five files.
- Grep of every caller of every changed function, with argument order and
  types read at each call site, including multiline calls.
- Include expansion of every shader from the registry map, duplicate top
  level definition scan, include order check against each lib's dependencies.
- Reserved word and keyword scan of every new identifier in the diff.
- Numeric old against new sweep of wrapDiffuse, fresnel, backScatter,
  snowSubsurface terms, and glint gates over caller input ranges.
- Babylon WGSL processor source check for how `fn main` is matched.

## Honest limits

- No WGSL validator (tint, naga) and no WebGPU adapter on this VM, so compile
  success is argued from source, not proven by a compiler. Findings 1 and 6
  are exactly the class of issue only a real compile settles, and both are
  one word renames to test on the target machine.
- The audit covers the five assigned includes and their callers. The other
  changed libs and changed caller shaders were not diffed here beyond include
  order and call sites, by design, since sibling auditors own them.
