# R5X-B04 Worm Skin Shader Design

Dept B Shader Lab, B4 worm skin. Design note only. No source files changed.

Sources studied:

- Current worm pair: `src/shaders/worm.vertex.wgsl`,
  `src/shaders/worm.fragment.wgsl`, plus `wormDepth.vertex.wgsl` and
  `wormPrepass.vertex.wgsl`.
- Current wiring: `src/shaders/registry.js`, `src/worm/worm.js`,
  `src/worm/wormGeometry.js`.
- Pristine template: `~/workspace/snowflow-reference/src/shaders/char.fragment.wgsl`.
- Shared includes as they stand in this repo: `lib/noise.wgsl`,
  `lib/shading.wgsl`, `lib/shadowLookup.wgsl`, `lib/atmosphere.wgsl`,
  `lib/spellLights.wgsl`.
- Prior maps: `docs/company/06-worm-geometry.md`, `r2-06-worm-skin.md`,
  `r2-07-worm-body.md`, `r5-06-worm-geometry.md`, `COMPANY.md` Round 5.

## Verdict

The worm skin design is sound and already follows the pristine character
pattern in its load-bearing parts: one mesh, material slots in `aux.x`,
baked occlusion in `aux.y`, world-space positions with an identity mesh
matrix, shared shadow lookup, shared aerial perspective, normals turned
toward the viewer, and a uniform list that matches the WGSL declarations.
Keep that skeleton. The Round 2 surface work (ring plates, dust, wet
throat, tooth translucency) also stays.

The repair work is contract hygiene plus two missing pristine terms:

1. Freeze one attribute contract. Two builders currently honour two
   dialects of it, and the shader quietly assumes the live `worm.js`
   dialect in three places (mouth arc sign, tooth occlusion ramp, throat
   occlusion values). A builder swap today changes the shading with no
   compile error to warn anyone.
2. Add the pristine environment specular term (`envBRDFApprox` plus a
   roughness-mip skyLUT sample). The current ambient sheen uses
   `fresnelSchlickRough`, which the pristine file documents as an
   overestimate at grazing angles on rough surfaces. On a 63 m dusty tube
   that error lands on every silhouette pixel.
3. Add spell lights through `spellLightingSurface`, the same call the
   pristine character makes. Abilities fire at arm's length from the
   rider, who stands on the worm. The back under the rider is currently
   the one large surface in the scene that ability light cannot reach.

Everything else in this note is staging, exact lists, and gates so the
owner or CEO can land the change in slices with a screenshot after each.

## What the pristine char.fragment teaches

Five patterns transfer directly. Two stay behind.

Transfer:

- Declaration order and completeness. Includes first, then varyings,
  samplers, uniforms grouped by source (camera and sun, cascades,
  material, fog and ambient, spell lights), then the shadow include,
  then local helpers, then `main`. Every uniform the material list names
  is declared, and every declaration is in the list. The worm fragment
  already does this; keep the shape when adding spell uniforms so the
  diff stays reviewable.
- Normal orientation. `N` is turned toward the viewer and the unflipped
  geometric normal `geoN` is kept for shadow lookup. The worm copies
  this exactly, and needs it for the throat funnel and tooth inner faces.
  `backFaceCulling = false` on the material is the matching half.
- Cotangent frame from screen-space derivatives, with the epsilon guard
  in `inverseSqrt(max(..., 1e-12))`. The worm `wormFrame` is the same
  function with body-axis comments. Derivative calls sit in uniform
  control flow, outside the slot branches. Keep that placement; WGSL
  derivative behaviour inside divergent branches is the classic silent
  corruption in this codebase shape.
- Lighting order. Wrapped diffuse, transmission, GGX specular, ambient
  SH plus ground bounce, ambient specular from the sky LUT, spell
  lights, emissive accents, aerial perspective last. The worm order
  matches except ambient specular and spell lights, which are the two
  additions proposed here.
- Footprint fades. The pristine weave and panel layers fade by pixel
  footprint (`fwidth`, uv derivative length), so detail dies exactly
  when a thread drops under a pixel at any angle. The worm fades micro
  detail by view distance only. Grazing views along the body compress
  ring plates far sooner than distance alone predicts, so add a
  footprint gate for crack, fleck, and groove-core terms (slice B4.2).

Stay behind:

- Charlie sheen and anisotropic GGX. Those model cloth fibre pile and
  weave direction. Hide plates want the plain GGX lobe plus the sun
  fresnel rim already present. The pristine comments also warn that
  Charlie applied flat becomes a uniform veil; on a huge tube the veil
  risk outweighs any fibre read. Skip both.
- CPU palette arrays (`matAlbedo`, `matParams`). The pristine figure
  keeps slot colours live-tunable from the CPU. The worm palette is
  procedural per slot (dorsal to belly gradient, groove bands, dust mix,
  tooth gradient) and cannot collapse into two vec4 tables without
  losing the look. Keep palette constants in the shader, keep
  `wormTint` as the single CPU-side multiplier. Accept the trade: colour
  tuning means a shader edit, same as Round 2 shipped.

## Current state audit, ranked

### 1. Two builders, two dialects, shader assumes one

The live mesh is built inside `src/worm/worm.js`. `wormGeometry.js` has
no importer. Both feed the same attribute names, and the values diverge:

| Channel | Live `worm.js` | `wormGeometry.js` | Shader assumption |
|---|---|---|---|
| Body length | 63 m (15 ahead, 48 behind) | 42 m | Breathing envelope, fades tuned to live arc |
| Max radius | 1.85 m at lip | 2.65 m | Relief scale rides `wormData.w`, safe |
| Radial verts | 24 plus seam | 28 plus seam | Safe |
| `uv.y` | `j / RADIAL - 0.25` | `s / around`, 0 at top | Fragment uses derivatives only, safe |
| Mouth `wormData.y` arc | Negative depth, 0 to -3.8 | `-z`, positive down the throat | Vertex `depth01 = clamp(-arc / 4.4, ...)` expects negative |
| Teeth `aux.y` ramp | 0.45 root, 0.95 tip | 0.38 root, 1.0 tip | Fragment `tipness = smoothstep(0.45, 0.95, ao)` expects live ramp |
| Throat `aux.y` | 0.72 down to 0.19, floor 0.06 | 0.62 down to 0.07, cap 0.04 | Glow and transmit key off `ao`, values shift the look |
| Teeth | 48 cones, 4 sides | 138 cones, 6 sides | Constant uv per tooth, frame guard covers it |

Freeze the live dialect as the contract (full table under Design).
Whoever adopts `wormGeometry.js` later flips mouth and teeth arc sign
and matches the occlusion ramps in the same edit. One builder survives;
the other gets deleted in that edit. Two builders honouring one contract
on paper will drift again.

### 2. Ambient sheen overestimates at grazing angles

Current code:

```wgsl
let skyFresnel = fresnelSchlickRough(NdotV, f0, roughness);
color += irradiance * skyFresnel * ao * mix(0.10, 0.38, wetAmt);
```

`fresnelSchlickRough` runs reflectance toward `1 - roughness` at grazing
angles. Dusty hide at roughness 0.8 still reflects about 0.2 of the
whole SH irradiance on silhouette pixels, scaled by 0.10. The pristine
file carries `envBRDFApprox` (Karis split-sum) precisely to correct
this, and samples the sky LUT at a roughness mip for direction. The
worm already binds `skyLUT` for aerial perspective, so the fix costs
one texture fetch and one local helper copied verbatim.

### 3. No spell light response

The pristine character treats spell lights as the dominant source at
close range. The worm fragment declares no spell uniforms and the
material sits outside the consumer list, so Sweep, Ribbon, and Bloom
light the sand and the rider while the back they stand on stays in sun
and ambient only. `spellLightingSurface` in `lib/spellLights.wgsl`
already accepts per-surface `f0`, roughness, and wrap, which the worm
computes per slot. The call is one line once the uniforms land.

### 4. Spice fleck seam mismatch

Flecks hash on `sector = floor((angle + PI) * 10.18591636)`, 64 sectors
around the body. Angle is continuous around the tube, and the seam
duplicate vertices carry angle values 2 PI apart, so sector values
either side of the seam differ by 64 and hash to unrelated cells. The
noise terms use `circ = vec2f(cos(angle), sin(angle))` and stay
seamless; the fleck term alone can draw a visible seam line where
flecks happen to land. Fix by wrapping sector into 0..63 with
`fract((angle + PI) / (2 * PI)) * 64.0` before the floor. Same cost,
seam closed. Integer harmonics (14 facet, 24 fold, 36 streak) are
already seam-safe.

### 5. Depth and prepass draw the undisplaced tube

Vertex relief, breathing, and breach flare displace the beauty pass by
about 4 cm typical at the head ring, 8 cm worst case. `wormDepth` and
`wormPrepass` take position only and draw the CPU tube. R2-07 judged
this invisible at ride distance against shadow bias 0.02 and metre-scale
post depth. Keep the judgement, keep the gate: if a POV shot shows
shadow edge crawl on the head ring or a TAA halo at the silhouette,
matching the passes means adding `uv`, `aux`, `wormData` attributes and
`wormTime`, `wormMouthGlow` uniforms to both depth materials and
copying the displacement block. That is a CEO wiring edit in `worm.js`,
listed under registration so the cost is visible before anyone starts.

### 6. Dorsal relief moves under the rider feet

Relief weights toward flanks and belly (`flankWeight` 0.55 at the top),
and breathing peaks near 1.3 cm at the rider section. The rider feet
sit at `RIDER_BACK_OFFSET` from the spine with no relief term, so the
hide can rise or sink a few centimetres through the boots across a
plate phase. Cross-dept request to the vertex owner: fade relief and
breathing to zero inside a small arc window around the rider station
(arc 15 m in live coordinates, since arc counts from the lip and the
rider sits 15 m behind it) weighted by topness. Fragment work cannot
fix this; the design records it so the screenshot gate watches for it.

### 7. Shadow constants differ from the character

Worm pushes `shadowSoftness` 1.5 and `shadowBias` 0.02. Character
pushes 1.4 and 0.012 for boot contact. A 63 m body self-shadowing
across ring grooves may genuinely want the larger bias. Tune only from
a screenshot showing acne in grooves or peter-panning at the lip, one
constant at a time, bias first.

## Design

### Frozen attribute contract

One mesh, identity world matrix, positions and normals rewritten on the
CPU each frame in world space. Attributes:

| Attribute | Type | Meaning |
|---|---|---|
| `position` | vec3f | World position, spine-bent on CPU |
| `normal` | vec3f | World normal |
| `uv` | vec2f | x counts ring plates from the lip at 1.35 m pitch, negative inside the mouth. y runs around the body, continuous across the duplicated seam vertex |
| `aux` | vec2f | x material slot 0 hide, 1 lip, 2 throat, 3 teeth. y baked occlusion 0..1 |
| `wormData` | vec4f | x spineT 0 at lip to 1 at tail. y arc metres from the lip, negative inside the mouth. z angle radians, 0 at top of back, PI at belly. w local radius metres |

Occlusion ramps frozen with the contract: teeth 0.45 root to 0.95 tip,
throat rings stepping down toward a floor near 0.06, hide groove floor
near 0.80 of the local topness term before vertex deepening. The vertex
stage may deepen `aux.y` further (groove, throat depth); the fragment
reads the result as `ao` and never assumes the raw baked value.

Varyings, vertex to fragment, unchanged from Round 2: `vWorld` vec3f,
`vNormal` vec3f, `vUV` vec2f, `vAux` vec2f, `vWorm` vec4f,
`vViewDist` f32. Depth and prepass varyings stay `vViewZ` and `vMask`
through the shared `prepass` fragment; depth writes through shared
`terrainDepth`.

### Slot design

All procedural, zero textures beyond the shared sky LUT and cascades.
Per slot the fragment resolves albedo, roughness, wrap, f0, cavity,
wet amount, rim amount and tint, transmit amount and tint, emissive.
Lighting then runs once, shared across slots, in pristine order.

| Slot | Albedo | Roughness | Wrap | Signature terms |
|---|---|---|---|---|
| 0 hide | Dorsal 0.30/0.18/0.11 to flank 0.44/0.29/0.17 to belly 0.56/0.43/0.29 by topness, plate banding, mottle, grain, cracks, dust mix toward 0.60/0.45/0.27 | 0.62 base, crest smoother, groove and dust rougher, clamp 0.08..0.95 | 0.25 | Ring slope normal tilt, 14-facet wave, dust by sky-facing plus groove collection, spice flecks in dust, rim 0.34 rising with dust |
| 1 lip | Darker hide 0.24/0.14/0.09 to 0.34/0.20/0.12, banding at reduced strength, light dust on top | 0.50 dry to 0.24 wet | 0.30 | Wet amount by topness, lower lip wetter, rim 0.52, transmit 0.12 |
| 2 throat | 0.19/0.062/0.045 with 24 radial folds, wet streaks at 36 around | 0.34 to 0.13 by wetness | 0.35 | Fold normal tilt, tight wet GGX lobe, transmit near rim keyed by ao, spice glow emissive keyed by depth and `wormMouthGlow` |
| 3 teeth | Amber root 0.44/0.33/0.20 to ivory tip 0.85/0.76/0.58 by tipness from ao ramp | 0.52 root to 0.30 tip | 0.12 | Transmit 0.16 root to 0.78 tip, warm ivory tint, rim 0.22 |

Detail fades: micro terms (crack, fleck, facet) fade 28 m to 85 m view
distance today; add the footprint gate from slice B4.2 so grazing
angles fade them sooner. Ring relief holds to 60 m and eases to 30
percent by 170 m, because plates over a metre wide stay readable far
past micro detail range.

Seam rules for any new term: angle enters through `circ`, through
integer harmonics of angle, or through a wrapped sector index. Raw
angle in a hash or a non-integer frequency breaks the seam. Arc and
ringId are safe along the body. `fract(uv.x)` is plate phase, phase 0
at the groove, phase 1 at the raised rear edge; vertex relief, fragment
banding, and fragment slope tilt all read that same phase and must move
together if the convention ever flips.

### Lighting order, final form

1. Orient normal toward viewer, keep `geoN`.
2. Resolve slot surface values, dust, cavity, emissive.
3. Normal relief: ring slope and facet tilt for hide and lip, fold tilt
   for throat, none for teeth. Frame from derivatives in uniform flow.
4. Cascade shadow through `sunShadow(world, geoN, vViewDist, noiseRot)`,
   gated at NdotL above -0.4, same as pristine.
5. Wrapped diffuse with cavity dimming.
6. GGX specular, plus tight wet lobe where wet amount is live.
7. Sun fresnel rim, cubed, gated by sun facing, softened in shadow.
8. Back-scatter transmission through `backScatter`, shadow softened to
   a 0.30 floor so the body shadow map leaves tooth and lip glow alive.
9. SH ambient plus warm sand bounce from below, scaled by ao and cavity.
10. Environment specular, new: sky LUT at roughness mip through
    `envBRDFApprox(f0, roughness, NdotV)`, scaled by ambient intensity
    and ao, weighted up on wet slots. Replaces the `fresnelSchlickRough`
    ambient sheen line.
11. Spell lights, new: `spellLightingSurface` with slot f0, roughness,
    and wrap, scaled by ao and cavity, gated on count above 0.5.
12. Emissive: spice flecks, throat glow.
13. Aerial perspective through `applyAerial`, last, always.

### Slices

Land in order, screenshot and console check after each, stop at the
first slice that breaks. Slices B4.1 and B4.2 touch the fragment only.
Slice B4.3 touches wiring and lands as one atomic edit across shader,
material list, and consumer registration.

- B4.0 Contract freeze. No code. This note plus owner agreement that
  live `worm.js` values are the contract. Gate: none, paper only.
- B4.1 Environment specular. Copy `envBRDFApprox` from pristine
  char.fragment verbatim, replace the ambient sheen block with the sky
  LUT sample. No uniform or registry change; `skyLUT` is bound already.
  Gate: silhouette against bright dunes holds colour, wet throat keeps
  sky reflection in shadow, hide rim stops lifting toward grey.
- B4.2 Seam and footprint fixes. Wrap fleck sector, add `fwidth` gate
  to crack, fleck, and groove-core terms. Fragment only. Gate: seam
  line absent at the top of the back in a close POV, rings stay clean
  looking along the body at grazing angle, no crawling under TAA.
- B4.3 Spell lights. Add include, three uniforms, material list
  entries, consumer registration, one lighting call. Gate: cast Sweep
  and Ribbon standing on the back, hide under the rider picks up the
  light, throat and teeth answer at close range, frame cost unchanged
  with no ability up (count gate skips the loop).

Out of scope for B4: sheen, anisotropy, CPU palette arrays, new
textures, new passes, geometry builder swap, depth pass displacement
matching. Each has a named trigger above if a screenshot demands it.

## Uniform list

### Current, required, verified against worm.js

Beauty material `worm`. Stage V is vertex, F is fragment. Every entry
is declared in WGSL, present in the material uniforms list, and set per
frame in `_pushUniforms` except `viewProjection`, which Babylon binds
from the active camera (jittered during prepass, which keeps prepass
depth aligned with the beauty pass).

| Uniform | Type | Stage | Source |
|---|---|---|---|
| `viewProjection` | mat4x4f | V | Babylon camera binding, never set by hand |
| `cameraPos` | vec3f | V, F | Active camera position, per frame |
| `sunDir` | vec3f | F | `sky.sunDir`, toward the sun |
| `sunRadiance` | vec3f | F | `sky.sunRadiance`, setColor3 |
| `shR` | array vec4f 9 | F | `sky.sh`, setArray4 |
| `cascadeMatrices` | array mat4x4f 3 | F | Shadow system via `bindMatrixArray` |
| `cascadeSplits` | vec4f | F | Shadow system splits |
| `cascadeParams` | array vec4f 3 | F | Shadow system paramData |
| `shadowTexel` | f32 | F | Shadow system texelSize |
| `shadowSoftness` | f32 | F | Constant 1.5 in worm.js |
| `shadowBias` | f32 | F | Constant 0.02 in worm.js, metres |
| `fogDensity` | f32 | F | Settings S |
| `fogHeightFalloff` | f32 | F | Settings S |
| `fogStart` | f32 | F | Settings S |
| `aerialStrength` | f32 | F | Settings S |
| `ambientIntensity` | f32 | F | Settings S |
| `wormMouthGlow` | f32 | V, F | 0.12 base plus 0.88 breach lift, 0..1 |
| `wormTint` | vec3f | F | Albedo multiplier, white default |
| `wormTime` | f32 | V | Module clock seconds, breathing phase |

Samplers, bound once at construction: `skyLUT` from `sky.lut`,
`cascade0`, `cascade1`, `cascade2` from shadow system maps.

Includes: `snowNoise`, `snowShading`, `snowAtmosphere` at the top,
`snowShadowLookup` after the uniform declarations. Include order
matters: shadow lookup needs `pcssShadow` from shading and reads the
cascade uniforms and samplers declared above it.

Depth material `wormDepth` per cascade: attribute `position` only,
uniform `lightViewProjection` mat4x4f set by the shadow system, define
`WORM_CASCADE n` per material so each cascade compiles its own effect,
fragment shared `terrainDepth`.

Prepass material `wormPrepass`: attribute `position` only, uniform
`viewProjection`, fragment shared `prepass`, `vMask` 0.

### Proposed additions, slice B4.3 only

| Uniform | Type | Stage | Source |
|---|---|---|---|
| `spellLightPos` | array vec4f 4 | F | Spell system, xyz world, w radius metres |
| `spellLightCol` | array vec4f 4 | F | Spell system, rgb colour, w intensity |
| `spellLightCount` | f32 | F | Spell system, live light count |

Plus include `snowSpellLights` after `snowShading` (it needs
`wrapDiffuse` and the GGX helpers). No other new uniforms in this
design. Tuning values stay as shader constants until a settings slider
earns its place.

## Registration steps

Current registration is already correct in the repo. Steps below are
the rebuild checklist and the exact edit points for slice B4.3, in
dependency order. Steps 1 to 3 fail at compile or bind time. Step 4
fails by camera angle. Steps 6 and 7 fail as missing shadows or wrong
post. Step 8 converts failures into a named boot error. Step 9 fails
as one-frame lag.

1. Registry, `src/shaders/registry.js`. Import each WGSL with `?raw`
   and add to the SHADERS map: `wormVertexShader`, `wormPixelShader`,
   `wormDepthVertexShader`, `wormPrepassVertexShader`. Includes map
   already holds `snowNoise`, `snowShading`, `snowAtmosphere`,
   `snowShadowLookup`, and `snowSpellLights` for B4.3. `registerShaders()`
   runs once in main before any material construction, guarded
   idempotent. A missing entry means the effect never becomes ready.
2. Mesh upload. `position`, `normal`, `uv`, `indices` through
   VertexData with updatable true. `aux` stride 2 and `wormData`
   stride 4 through `setVerticesData` after `applyToMesh`. Identity
   quartet on the mesh: `alwaysSelectAsActiveMesh = true`,
   `isPickable = false`, `freezeWorldMatrix()`,
   `doNotSyncBoundingInfo = true`. Rendering group 1. Skip the quartet
   and Babylon culls a world-space tube by a stale local bounding box;
   the worm vanishes at some camera angles while its shadow stays.
3. Beauty material. ShaderMaterial name `sandworm`, vertex `worm`,
   fragment `worm`, attributes `position, normal, uv, aux, wormData`,
   uniforms exactly as the table above, samplers `skyLUT, cascade0,
   cascade1, cascade2`, `shaderLanguage: ShaderLanguage.WGSL`,
   `backFaceCulling = false` for the throat. Bind sky LUT and cascade
   textures once at construction with `setTexture`. The attribute list,
   uniform list, and WGSL declarations are one contract in three places;
   any mismatch is a compile or bind failure. The Round 2 `wormTime`
   incident is the type specimen.
4. Per-frame order. CPU spine bend and `updateVerticesData` for
   position and normal first, uniform push after camera move and
   cascade refit, mirroring character update then sync. `viewProjection`
   stays Babylon-bound. Uniform values come from sky, shadow system,
   settings S, and worm state exactly as the table lists.
5. Shadow casting. `worm.registerShadowCaster(2)` from main, factory
   creating one `wormDepth` material per cascade with define
   `WORM_CASCADE n`, attributes `position`, uniform
   `lightViewProjection`, fragment `terrainDepth`,
   `backFaceCulling = false`. Two cascades cover the near splits for a
   body that lives beside the rider.
6. Depth prepass. `worm.registerPrepass(depthPass)` from main, vertex
   `wormPrepass`, fragment `prepass`, attributes `position`, uniform
   `viewProjection`, `backFaceCulling = false`. Register shadow caster
   and prepass as separate steps so a black frame after one step names
   its culprit; prepass depth feeds TAA, shafts, depth of field, and
   reflections, so poison there blacks post while beauty stays fine.
7. Warm-up. One real `update(0)` with a straight worm at the origin so
   buffers hold real triangles, then `whenReady` on beauty, each depth
   material, and prepass behind the loading screen. A WGSL compile
   error surfaces at boot with a name instead of a silent missing worm
   or a 25 second stall mid-load.
8. Slice B4.3 spell wiring, atomic. In one edit set: add
   `#include<snowSpellLights>` and the three spell uniform declarations
   to `worm.fragment.wgsl`, add `spellLightPos`, `spellLightCol`,
   `spellLightCount` to the material uniforms list in `worm.js`, and
   add the worm material to the spell consumer list in main
   (`spells.addConsumers(...)`). Any subset breaks the contract:
   consumer registration without declarations fails binding, declarations
   without list entries risk compile failure, declarations and list
   without consumer registration leave zeros and a dark back with no
   error anywhere.
9. Optional pass matching, only on screenshot evidence. Add `uv`,
   `aux`, `wormData` attributes and `wormTime`, `wormMouthGlow`
   uniforms to depth and prepass materials, copy the vertex displacement
   block into both vertex shaders. Trigger: shadow edge crawl on the
   head ring or silhouette halo in post. Cost is small; the reason to
   wait is that three copies of displacement logic drift, and a shared
   include for the block should land with it if the trigger fires.

## Acceptance gates

Real player POV screenshots in Anthony desktop Chrome, per standing
order. Code inspection alone never passes a visual gate. The VM has no
WebGPU adapter, so every gate below waits on that machine; frame cost
claims stay estimates until measured there.

- Baseline before B4.1: ride POV behind and side, mouth and teeth
  visible in a turn, backlit silhouette against dunes, throat close
  view during breach. Save as the comparison set.
- B4.1: same angles. Silhouette colour holds, no grey lift on dusty
  hide edge, wet throat reflection present in shadow.
- B4.2: close POV along the back showing the seam line position,
  grazing view down the body for ring aliasing, still frame for TAA
  crawl check.
- B4.3: Sweep and Ribbon cast while riding, light visible on the back
  and head, no light leak through the body onto the far flank beyond
  wrap falloff, idle frame unchanged with no ability up.
- Standing checks every slice: console clean, boot reaches title,
  cast shadow present on dunes, rider feet contact on the back across
  a plate phase and a breathing cycle, breach glow pulse in throat.

## Risks and open items

- Ring relief sign. Fragment slope tilt and vertex relief stack, and
  the combined sign reads only in a render. First fix knob if plates
  look inverted: relief strength 0.34 in the fragment normal block,
  then slope sign. R2-06 flagged the same risk; it stays open until a
  POV shot closes it.
- Dust strength on the back under the rider. Dust mixes up to 0.58
  toward pale sand where sky-facing, groove, and patch noise align.
  The rider stands in the dustiest zone. Screenshot decides whether
  the back reads desert-worn or washed out.
- Albedo brightness against AgX. Hide values 0.30 to 0.56 linear sit
  far above the stillsuit palette near 0.02. The worm should read
  massive and sunlit beside a near-black rider, and the gap may still
  push the hide toward the dune value and lose separation. `wormTint`
  is the fast global knob; slot constants are the real fix.
- Spell light radius. Ability lights carry radius in metres tuned for
  sand and cloth. On a 3.7 m diameter tube the falloff may read as a
  hard disc on the back. Tune through the spell system radius or a
  worm-side scale on the `spellLightingSurface` result, screenshot
  first.
- Builder adoption. The contract freeze makes `wormGeometry.js`
  adoption a deliberate edit with arc sign and occlusion ramp changes
  plus deletion of the losing builder. Until then the file is reference
  geometry with a warning label, and this note is the label.

## Requests for CEO

1. Approve slice order B4.1, B4.2, B4.3 with screenshot gates, or hold
   B4.3 until abilities get their own pass.
2. Confirm live `worm.js` attribute values as the frozen contract, and
   schedule the losing builder deletion with whoever adopts
   `wormGeometry.js`.
3. Route the dorsal relief rider-station fade to the vertex owner as a
   cross-dept request.
