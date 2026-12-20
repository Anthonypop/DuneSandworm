# Dept B5: Backlit Scarf Shader Plan

Scope: read-only study, this note is the only write. Sources: pristine
`~/workspace/snowflow-reference/src/shaders/cloth.vertex.wgsl`,
`char.vertex.wgsl`, `char.fragment.wgsl`, `lib/shading.wgsl`, checked against
the current DuneSandworm copies plus `src/character/cloth.js` and
`src/character/character.js`.

## What pristine does

Pristine cloth vertex (43 lines) is a dumb pass-through. It reconstructs the
surface with `sampleCloth` from `position = (u, v, panelIndex)` and emits the
same five varyings as `char.vertex.wgsl` (`vWorld`, `vNormal`, `vUV`, `vAux`,
`vViewDist`), so body and garments share one fragment shader. It declares no
`sunDir` and does no lighting at all. Panel identity exists only as the
`panelParams` index in `position.z`, and `panelParams.w` is unused (written
as 0 in `character.js`).

All cloth lighting lives in pristine `char.fragment.wgsl`, keyed by material
slot `aux.x`. Backlit cloth already exists there as one term:

```wgsl
let back = backScatter(N, L, V, 0.4, 4.0, 1.0);
color += sun * albedo * back * transmit * uniforms.sssStrength
       * mix(0.35, 1.0, shadow);
```

`transmit` is `matParams[slot].z`. Slot 5 (trim and scarf) carries 0.12 in
both pristine and current `PARAMS`. `backScatter` in `lib/shading.wgsl` peaks
when the eye looks through the surface toward the sun, with a distortion
offset along the normal. Sheen (Charlie, grazing gated) and anisotropic GGX
sit beside it, both gated on `NdotL > 0`, so a fully backlit face gets
transmission plus ambient rim only. The normal is flipped to face the viewer
before any of this, which is right for a thin two-sided sheet.

## What the current build stacked on top

The current scarf now has three separate backlit mechanisms, and they
multiply into each other:

1. Vertex AO lift in `cloth.vertex.wgsl`. For slot 5 it measures
   `pow(dot(viewRay, sunDir), 3)`, scales by length `v`, edge thinness from
   `abs(cos(2 pi u))`, and a grazing term, then multiplies `aux.y`, capped at
   2.1. Baked AO at the tip is about 0.5 after the length gradient, so the
   cap allows roughly 4x ambient at the tip. `ao` feeds ambient irradiance,
   ambient sheen, sky reflection, and spell light. It never touches the sun
   diffuse or the transmission term. The glow colour therefore comes from sky
   irradiance times albedo, and spell light gets amplified by sunlight
   geometry, which is the wrong coupling.
2. The pristine fragment transmission term, unchanged, still at slot 5
   strength 0.12 times global `sssStrength` 0.9.
3. A warm silhouette rim gated by `0.5 - 0.5 * dot(V, L)`, plus a slot 5
   emissive floor `0.10 + 0.55 * rimEdge` with no sun-direction gate at all.
   The emissive pushes edge pixels toward bloom even with the sun in front.

Two further faults matter for a backlit read:

- Shadow lookup is skipped when `NdotL <= -0.4`, leaving `shadow = 1`. That
  is exactly the deep backlit case, so the scarf transmits at full strength
  even when the rider or the worm body blocks the sun. The `mix(0.35, 1.0,
  shadow)` floor softens this further. A glowing scarf inside the worm
  shadow will read as emissive cloth.
- Transmission has no thickness. Face centre, thin edge, fold, and tip all
  transmit alike, because the fragment stage receives no panel coordinates.
  The vertex stage knows `u` and `v` and already derives a thinness factor,
  then spends it on the AO channel where it also brightens spell light.

Slot 5 is also shared with the static face wrap, bands, and cuffs on the body
mesh, so a fragment change gated on slot 5 alone lights the trim too. Any
scarf-only term needs a panel signal, and pristine left one spare:
`panelParams.w`.

## Plan: one fragment transmission term, fed by a thinness varying

Goal look: spice orange ribbon that goes translucent and saturated when the
chase camera looks through it toward a low sun, strongest at edges and tip,
quiet with the sun in front, dark when occluded. Keep weave ribs, woven
border, and tip gradient. Move every sun-direction effect into the fragment
stage where shadow, albedo, and sun radiance already live.

### Step 1: baseline shots, no code

Four chase POV screenshots at rest and at stream speed: sun behind the rider
(camera looking into the sun), sun in front, sun side-on, and scarf inside
the worm body shadow with the sun behind. These are the acceptance frames
for every later step. Judge from screenshots, per the standing gate rule.

### Step 2: shadow gate fix only

In `char.fragment.wgsl`, sample `sunShadow` whenever `transmit > 0.001` for
the slot, in addition to the existing `NdotL > -0.4` case. Character screen
area is small, so the extra PCSS taps cost little. Change the transmission
shadow factor from `mix(0.35, 1.0, shadow)` to `mix(0.12, 1.0, shadow)` so
occluded cloth keeps a faint scatter floor and loses the glow. Screenshot
the occluded frame before touching anything else. This step is safe alone
and fixes the worst artefact.

### Step 3: pass thinness through a new varying

- `character.js`: write a per-panel transmission scale into
  `panelParams[i * 4 + 3]`. Scarf 1.0, cloak 0.25, everything else 0. Depth
  and prepass shaders ignore `w`, so they stay untouched.
- `cloth.vertex.wgsl`: add `varying vCloth: vec2f` carrying
  `(thinness, panelScale)`. Thinness reuses the existing face factor:
  `mix(1.0, 0.45, face)` for edges, raised toward the tip with
  `mix(thin, 1.0, smoothstep(0.7, 1.0, v) * 0.5)`. Panels with scale 0 pass
  thinness 0.
- `char.vertex.wgsl`: emit `vCloth = vec2f(0.0)` so the shared fragment
  links for the body mesh and the face wrap stays out of the scarf term.
- Fragment: scarf transmission gain becomes
  `transmit * vCloth.y * mix(0.45, 1.0, vCloth.x)`, replacing the flat slot
  value for cloth panels while body trim keeps the pristine behaviour.

### Step 4: retire the vertex AO lift, rebalance in one place

- `cloth.vertex.wgsl`: delete the backlit `aux.y` multiplier and the cloak
  whisper lift. Keep the length gradient, border pinstripes, tip band, weave
  ribs, and the normal guard. `aux.y` returns to a true occlusion value at
  or below 1, so ambient, sky reflection, and spell light stop responding to
  sun direction. The border stripes still ride `aux.y`, which means they
  show in ambient and fade in direct sun. If the Step 1 shots show the
  border vanishing front-lit, move the stripe factor into `vCloth` as a
  third channel later. That is a separate diff with its own screenshot.
- `char.fragment.wgsl`: raise slot 5 `PARAMS` transmission in
  `character.js` from 0.12 into the 0.35 to 0.6 range, since one term now
  carries the whole effect. Tune on the sun-behind frame. Leave global
  `sssStrength` alone. It is the sand bounce setting and also drives snow,
  crystal, and water materials, so it is the wrong knob for one garment.
- Saturate the transmitted colour. Replace plain `albedo` in the scarf term
  with `pow(albedo, vec3f(1.4))` scaled up, so green and blue absorb faster
  through the cloth and the glow goes deep orange instead of pale. Check
  against AgX rolloff on the screenshot. Cap the term so the tip stays
  below the sun disc value and bloom only catches the rim.
- Cut the slot 5 emissive floor to a shade-only floor, for example
  `0.04 + 0.20 * rimEdge * backlit`, reusing the rim term backlit factor.
  The warm rim itself stays. It draws the silhouette and it is already
  gated correctly.

### Step 5: optional fold darkening

If folds still glow uniformly in the Step 4 shots, attenuate by optical path
through the sheet: `path = 1.0 / max(abs(dot(geoN, L)), 0.25)`, gain scaled
by `exp(-0.55 * (path - 1.0))`. Face-on cloth transmits most, edge-on folds
go darker, and the silhouette rim carries the edge instead. Use `geoN`
before the weave perturbation so the term stays smooth. Only add this if a
screenshot asks for it.

## Risks and guards

- Varying mismatch between `char.vertex.wgsl` and `cloth.vertex.wgsl` breaks
  one of the two materials at compile time. Babylon reports it at warm-up,
  behind the loading screen, so it fails loud and early.
- `backScatter` sign convention is documented in `lib/shading.wgsl`: `L`
  points toward the sun and the lobe is measured against `-H`. Keep the call
  shape and change only gain and colour, so the lobe cannot invert.
- The flipped viewer-facing normal is fine for transmission on a sheet. Both
  faces give nearly the same lobe, which matches thin cloth. Thickness comes
  from `vCloth`, where the panel geometry is known.
- Do not tune by numbers alone. Each step lands with the four baseline
  frames re-shot, and the sun-front frame must stay unchanged apart from the
  emissive cut. If the front-lit scarf dulls, the emissive floor went too
  far and Step 4 gets split.

## Acceptance

Build passes, warm-up compiles both materials, and the four POV frames show:
translucent saturated tip and edges looking into the sun, no glow inside the
worm shadow, unchanged front-lit read, border and ribs still visible at
chase distance, face wrap and cuffs unchanged.
