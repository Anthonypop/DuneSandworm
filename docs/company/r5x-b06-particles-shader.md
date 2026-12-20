# R5X B06 Particles shader: sand spray recolour plan

Department B, Shader Lab, seat 06. Read only study. This note is the
only file written. Any source change goes through the particles owner
or the CEO as a proposed diff.

Sources studied:

- Pristine `~/workspace/snowflow-reference/src/shaders/spray.fragment.wgsl`
- Pristine `~/workspace/snowflow-reference/src/shaders/spray.vertex.wgsl`
- Pristine `~/workspace/snowflow-reference/src/vfx/particles.js`
- Prior study `docs/company/r5-12-particles.md`
- Current Dune palette anchors in `src/shaders/snow.fragment.wgsl`
  and `src/shaders/wake.fragment.wgsl`
- Current working tree spray shader, checked only to prevent a
  double application

## Verdict

Recolour the spray with one line in the fragment shader. Leave the
vertex shader, particle pool, emission rates, lifetimes, sizes, drag,
alpha curve, uniforms, samplers, and caller contract untouched for
the first gated build.

The pristine fragment shader already has the right structure for
sand. It shades each billboard as a sphere, breaks the disc edge with
noise, reads the shadow cascades, adds wrap diffuse sun, adds a
forward scatter lobe for views toward the sun, adds sky irradiance
fill, adds spell lighting, and finishes with aerial perspective.
Colour enters through one shared `albedo` value at pristine line 111:

```wgsl
let albedo = vec3f(0.92, 0.94, 0.98);
```

That near white, blue leaning value is the snow tell. Every direct
colour path below it multiplies `albedo`, so replacing that one value
warms the whole system in one reviewable step.

## How pristine spray carries colour

The vertex shader carries no colour. It reads two rows from the data
texture, spins the billboard corner from the particle seed, places a
camera facing quad, and passes world position, corner, state, and
view distance to the fragment stage. State is
`(age01, seed, kind, alpha)`. Kind 0 is powder. Kind 1 is a heavier
clod. A dead particle has size 0, so its corners collapse and it
produces no fragments.

The fragment stage uses kind for edge hardness, opacity, and forward
scatter strength. Powder gets a softer edge and alpha cap 0.36. A
clod gets a harder edge and alpha cap 0.55. Density comes from many
translucent grains overlapping. That behaviour suits airborne sand
well: fine dust should hang as a soft curtain, coarse grains should
read as harder thrown grit, and one puff alone should stay
translucent.

Colour paths in pristine order:

| Path | Pristine lines | Recolour effect |
| --- | --- | --- |
| Wrap diffuse sun | 111 to 113 | Warm albedo turns the lit side tan and keeps shadow darkening intact. |
| Forward scatter | 123 to 125 | Sun times warm albedo gives an amber backlit plume. Powder keeps the stronger glow through `(1.0 - kind * 0.5)`. |
| Sky irradiance fill | 127 to 128 | Warm albedo filters the sky fill, so the shade side stays sandy while still receiving sky light. |
| Spell lighting | 134 to 139 | `spellLightingParticle` multiplies albedo, so ability light tints sand instead of lighting white powder. |
| Aerial perspective | 141 to 146 | Shared fog and haze apply after colour, keeping distant spray consistent with terrain and wake. |

No new uniform is needed. No registry change is needed. The snow
prefix in include names can stay, since renaming shared includes
would widen the diff for zero visual gain.

## Proposed diff

Owner applied, one line, pristine
`src/shaders/spray.fragment.wgsl` line 111. `kind` is already in
scope.

```diff
-    let albedo = vec3f(0.92, 0.94, 0.98);
+    let albedo = mix(vec3f(0.72, 0.53, 0.32), vec3f(0.60, 0.40, 0.21), kind);
```

Palette reasoning:

- Kind 0 dust at `(0.72, 0.53, 0.32)` reads pale and sun bleached.
  It sits near the current loose sand anchor `(0.72, 0.54, 0.32)` in
  the terrain shader, with a touch more separation from the ground
  so a hanging curtain stays visible against a dune face.
- Kind 1 grain at `(0.60, 0.40, 0.21)` reads deeper and redder. It
  sits near the terrain base sand `(0.62, 0.44, 0.24)` and inside
  the wake range from base `(0.50, 0.34, 0.19)` to crest
  `(0.80, 0.62, 0.38)`, so plume, trench wall, and dune share one
  material family.
- The red to blue ratio does the work. Pristine snow is roughly
  balanced with blue highest. Dust drops blue to 0.32 and grain to
  0.21, which removes the smoke and snow reading while keeping
  enough green to avoid a flat orange cartoon look under a warm sun
  and tonemapping.
- A kind value between 0 and 1 blends cleanly, so existing callers
  keep their contract. A future kind 2 population needs a clamped
  grain factor before reuse, since `mix` extrapolates past 1.

## Expected result by view

- Riding down sun: spray reads tan against the trench and slightly
  darker than the lit dune behind it. Spherical shading keeps a lit
  side and a shade side on each puff.
- Riding toward the sun: the forward scatter lobe warms into amber.
  Fine dust glows more than coarse grain, matching the existing
  kind weighting.
- Inside worm or terrain shadow: direct sun and most forward
  scatter fall away through the cascade lookup. Sky fill remains,
  filtered by warm albedo, so shadowed spray should read brown grey
  rather than blue grey.
- Inside an ability: spell colour multiplies the sand albedo, so a
  spice bloom curtain can read lit from within while keeping a
  mineral base.
- At distance: aerial perspective pulls spray toward the same haze
  as terrain and wake. The plume should settle into the scene
  instead of floating as a separate coloured layer.

## Staged follow ups, each behind a screenshot

Land the one line first. Judge it in a player POV screenshot before
spending more complexity. Candidate second steps, in order, each as
its own small diff:

1. Shade side too blue: warm the sky fill only, for example multiply
   the `shIrradiance` term by a mild warm tint such as
   `vec3f(1.06, 0.92, 0.74)`. Change this only if the screenshot
   shows blue grey shade. The albedo change may already be enough.
2. Puffs too soft and cloudy: lower wrap diffuse from 0.75 toward
   0.45 for harder mineral separation between lit and shade sides.
   This changes form reading, so it deserves its own gate.
3. Plume too thin or too solid: tune alpha caps 0.36 and 0.55 in
   small steps. Alpha interacts with emission rate and overlap, so
   judge it at riding speed with the wake running. Watch for an
   opaque tan wall behind the worm.
4. Plume too uniform: add seed based albedo jitter from `state.y`,
   plus a rare spice orange fleck. Keep the fleck share low. Spice
   should sparkle inside the curtain, never turn the whole plume
   orange.
5. Dust hang time, pool growth, ambient motes, and breach bursts:
   separate systems work with the particles and wake owners. None
   of these belongs in the recolour diff. Stacking emission scale
   in two places caused the opaque wall risk flagged in prior
   rounds, so size and life tuning needs one owner per change.

## Current working tree caution

The working tree spray shader already carries a much larger sand
conversion: dust albedo `(0.72, 0.53, 0.32)`, grain albedo
`(0.60, 0.40, 0.21)`, seed jitter, spice flecks, core shading,
transmission, ground bounce, grain glints, ambient motes, and a new
`glintIntensity` uniform. The pool and vertex shader also carry
matching changes.

So the pristine one line diff is the safe plan from the reference
base, and it must never be applied blindly on top of the working
tree. The owner should pick one route at the gate:

- Route A, minimal: start from pristine spray, land the one albedo
  line, screenshot, then add staged follow ups one at a time.
- Route B, keep the expanded shader: treat this note as the palette
  audit. The base albedos already match the proposed values, so
  review the extra terms on their own merits and screenshot each
  risk area: backlit transmission strength, spice fleck share,
  mote visibility, and alpha density at speed.

Route A is the lower risk path for a clean gate. Route B may look
richer, and it needs more screenshot evidence before it earns trust.

## Acceptance checks

- Build passes with no shader compile errors.
- Player POV screenshot riding down sun: spray reads tan against
  sky, dune, and trench wall, with no white or blue grey puffs.
- Player POV screenshot riding toward the sun: plume glows amber
  and keeps internal variation instead of clipping to flat white or
  flat orange.
- Shadow check: spray thrown inside the worm shadow goes dark and
  stays warm in shade.
- Ability check: spray inside a lit ability picks up emitter colour
  while keeping a sand base.
- Near camera check: a puff crossing the camera stays translucent
  and clears quickly, with no opaque wall filling the frame.
- Behaviour check: `liveCount` at riding speed matches the pre
  change build, since the recolour touches no simulation value.
- Isolation check: hiding the spray mesh leaves a correct scene
  underneath, confirming spray remains an additive visual layer.

## Risks

- Too dark against shadowed dunes: raise dust albedo slightly
  before touching alpha, since brightness and density solve
  different problems.
- Too orange under warm sun plus tonemapping: pull green up a
  little or red down a little in both albedos, keeping the dust to
  grain gap.
- Grey smoke reading at distance: check aerial perspective strength
  with terrain and wake in frame before changing spray alone. The
  shared haze should move all three systems together.
- Kind values past 1: clamp before any new population reuses the
  albedo mix.

One line, warm albedo, everything else held still. Screenshot it,
then spend complexity where the screenshot asks for it.
