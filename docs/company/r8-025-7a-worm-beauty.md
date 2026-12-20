# R8 025 Step 7a worm beauty: head placement defect and smallest fix

Role: employee 25, topic 7a-worm-beauty. Design note only. Zero source edits.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-031, r7-035, r7-040,
src/vfx/surfWake.js, src/shaders/lib/wake.wgsl, src/shaders/wake.vertex.wgsl,
src/character/character.js, src/shaders/char.vertex.wgsl,
src/shaders/char.fragment.wgsl, src/shaders/registry.js, src/main.js.
Tree state changed during this round: src/worm/wormGeometry.js,
src/worm/worm.js, src/shaders/lib/worm.wgsl, worm.vertex.wgsl and
worm.fragment.wgsl now exist, with main.js and registry.js wiring.
WORM_SHADOW and WORM_PREPASS flags sit false. This note audits that
landed 7a code and proposes the smallest fix before the gate shot.

## Teach-back: original mechanism we copy

- Wake spine, surfWake.js: SPINE_MAX 96 samples, SPINE_STEP 0.30 m.
  History lives in preallocated Float32Array fields. CPU resolves
  per-column values once and uploads one 96 by 3 RGBA float RawTexture,
  nearest sampling, clamp wrap. The shader reads finished numbers.
- lib/wake.wgsl holds one surface function, wakePoint, shared by
  beauty, depth and prepass vertex shaders. One definition keeps
  shadow shape equal to drawn shape. wakeSpine runs Catmull-Rom over
  textureLoad reads with clamped indices and max(count, 2.0).
- wake.vertex.wgsl guard shape: normal from differencing, select up
  vector when cross length falls under 1e-7, divide by max(nl, 1e-8).
  Denominators use max(value, 1.0). Copy this shape in worm code.
- Wake warmUp lays a synthetic straight spine, uploads, forces the
  mesh visible, pushes uniforms, then awaits whenReady per material
  with the mesh argument. Real triangles rasterise behind the loading
  screen. A WGSL error rejects with a named label inside 25 s.
- Wake material: ShaderMaterial, WGSL language, explicit attributes,
  uniforms and samplers lists, backFaceCulling false, samplers bound
  once at construction, SPELL_LIGHT_UNIFORMS spread in the list.
  _pushUniforms values: shadowSoftness 1.5, shadowBias 0.018, fog and
  ambient terms from settings S, sun and SH from sky, cascade matrices
  through bindMatrixArray.
- Character material, character.js: PALETTE slots carry rgb plus
  roughness, values very dark and very saturated on purpose. Warm low
  sun plus AgX compression eats albedo, measured off the render.
  aux attribute carries material slot plus baked occlusion. UVs carry
  metres of surface. One fragment shader shades every slot.
- char.fragment.wgsl order: includes snowNoise, snowShading,
  snowSpellLights, snowAtmosphere, uniforms, then snowShadowLookup.
  Normal turns toward viewer, geoN feeds sunShadow, wrapped diffuse,
  SH ambient, spellLightingSurface, applyAerial last.
- main.js anchors today: registerShaders line 84 area, wake built
  after spray, spells.addConsumers lists every spell lit material,
  warm-up order terrain, figure, spray, wake, spells, sky, depthPass,
  post, then three real scene.render frames. Loop: figure.sync after
  shadow refit, then wake.update, then spray.update.
- dt rule from SNOWFLOW_NOTES: dt 0 into division made NaN lean, NaN
  carve, NaN camera roll, black canvas, live HUD. Clamp and damp pass
  NaN through forever. The worm spine inherits this exposure.

## Landed 7a code, audit summary

Sound parts, keep as is:

- wormGeometry.js: 63 m loft, RADIAL 28, LENGTH_SEGS 180, radius
  profile table, mouth funnel slot 2, teeth slot 3, lip slot 1 for
  arc under 1.4 m, hide slot 0. Attributes position, normal, uv in
  metres, aux stride 2, wormData stride 4 with spineT, arc, angle,
  radius. Identity quartet set: alwaysSelectAsActiveMesh, isPickable
  false, freezeWorldMatrix, doNotSyncBoundingInfo, metadata counts.
- worm.js: 96 stations, 96 by 4 spine texture, row 0 xyz plus arc,
  row 1 right plus radiusScale, row 2 up plus mouth01, row 3 zeros.
  ALBEDO four slots, dark values in the character lesson range:
  hide 0.055 0.038 0.026 rough 0.86, lip 0.085 0.052 0.034 rough 0.72,
  mouth 0.030 0.012 0.010 rough 0.95, teeth 0.320 0.290 0.240 rough 0.55.
  Spell uniforms ship whole: JS spread, WGSL declarations, include,
  addConsumers entry. Contract complete in one slice.
- worm.fragment.wgsl: groove darkening keyed on arc metres with
  footprint fade, sand dusting on up-facing hide, darker belly, baked
  ao, wrapDiffuse 0.22, shadow receive through sunShadow, SH ambient
  plus bounce, mouth ember term, spell light term, applyAerial last.
  Receive shading works in 7a. Cast shadow waits for 7b, expected.
- Seed pose: head 20 m ahead plus 7 m right of spawn, body trailing
  63 m with sine sway amplitude 2.2 m, centre lift radius times 0.42,
  so the belly sits buried and the back breaks the sand line. Gate
  shot judges the lift number. Tune later with numeric-only diff.

## Defect proven by maths: head rings double-count arc

wormSkinPoint in lib/worm.wgsl places a vertex at spine centre for
spineT, then adds fwd times zLocal times step(spineT, 0.12), with
zLocal clamped to -6.0..0.5. Body vertices carry local z equal to
minus arc. Spine centre already sits arc metres behind the head.
The zLocal term adds arc again for every ring with spineT under 0.12.

Placed depth behind head, body rings:

| arc m | spineT | placed depth m |
|---|---|---|
| 0 | 0.000 | 0.00 |
| 1.2 | 0.019 | 2.40 |
| 3 | 0.048 | 6.00 |
| 6 | 0.095 | 12.00 |
| 7 | 0.111 | 13.00 |
| 7.56 | 0.120 | 13.56 |
| 8 | 0.127 | 8.00 |
| 12 | 0.190 | 12.00 |

Head section stretches across 0..13.56 m, then folds back to 8 m.
Body surface from 8 m to 13.56 m draws twice, once stretched and
once true. Lip band and first grooves land far from authored arc.
Mouth funnel stretches too: geometry gives funnel vertices spineT
from arc equal to minus z times 0.4, so throat z -5.4 sits at centre
arc 2.16 plus zLocal -5.4, placed depth 7.56 m against authored
5.4 m. Teeth rows shift back by their arc values 0.3..0.5 m.

Screenshot symptom to expect: long smooth head cone, lip band
smeared, groove spacing wide near head then tight, possible double
surface shimmer where the fold overlaps. Fix before the gate shot,
else the gate judges a placement bug as a palette problem.

## Exact smallest next diff

Two files. Zero new uniforms. Zero palette change. Zero main.js change.

File 1, src/shaders/lib/worm.wgsl. wormSkinPoint gains a slot
parameter. Mouth and teeth slots use spineT 0 for the centre and keep
zLocal. Hide and lip slots use spineT and drop zLocal whole.

```wgsl
fn wormSkinPoint(wormTex: texture_2d<f32>, wormCount: f32, spineT: f32, slot: f32, localPos: vec3f) -> vec3f {
    let mouthPart = select(0.0, 1.0, slot > 1.5);
    let effT = select(spineT, 0.0, slot > 1.5);
    let denom = max(wormCount - 1.0, 1.0);
    let fcol = clamp(effT, 0.0, 1.0) * denom;
    // centre, right, up, fwd, scale lines unchanged
    let zLocal = clamp(localPos.z, -6.0, 0.5);
    return centre + right * localPos.x * scale + up * localPos.y * scale + fwd * zLocal * mouthPart;
}
```

File 2, src/shaders/worm.vertex.wgsl, one call site line:

```wgsl
let world = wormSkinPoint(wormTex, uniforms.wormCount, vertexInputs.wormData.x, vertexInputs.aux.x, vertexInputs.position);
```

Contract note for 7b and 7c: wormDepth and wormPrepass vertex
shaders must pass aux.x the same way, and their JS attribute lists in
worm.js _makeDepthMaterial and registerPrepass must gain "aux".
Today those lists hold position, normal, wormData. Add aux in the
7b diff, same commit as the depth shader. Shadow shape then matches
beauty shape by construction, wake rule.

Optional rider in the same commit, two lines, r7-035 audit point:
warmUp takes cameraPos so warm frames shade with the real camera
instead of the origin. worm.js: `async warmUp(cameraPos)` plus
`if (cameraPos) this._camPos.copyFrom(cameraPos);` before sync.
main.js line 184 area: `await worm.warmUp(rig.camera.position);`
Compile succeeds either way. Aerial and view terms in the three warm
frames read true with the argument.

## NaN spine guard, audit plus gaps

Landed guard, worm.js, matches the mandatory design:

1. update checks dt finite and positive first. Bad dt skips
   integration and still runs sync. Title frames and freeze frames
   stay harmless.
2. simDt clamps into 0.0001..0.1. Raw dt enters zero denominators.
   Division by dt appears nowhere in the module.
3. Controller position, facing and speed pass Number.isFinite before
   any history write. Seed falls back to facing 0 and position 0 on
   bad reads. Terrain heightAt result validates finite with
   controller y, then 0, as fallbacks.
4. Seed writes every station, all four rows, count fixed at 96.
   Texture holds finite values from the first upload. Frame one
   draws the parked worm at spawn.
5. Pre-upload scan checks all 1536 texData floats. Failure reseeds
   once and rescans. Second failure hides the mesh and warns once
   with the offending index. NaN stays off the GPU texture.
6. WGSL side: wormSafeAxis fallback under length 1e-7, divide by
   max(l, 1e-8), spine denominator max(wormCount - 1.0, 1.0), column
   clamp 0..95, radiusScale clamp 0.05..2.0, spineT clamp 0..1.

Gaps, ranked, each a one-line fix in its own slice:

- Upload failure latch: _seeded stays true after a failed _upload,
  so later frames skip retry until a 400 m teleport reseeds. Set
  this._seeded = false on second scan failure. Retry then runs next
  frame through the existing seed path.
- Teleport threshold 400 m: parked worm stays at spawn while the
  player rides away. Correct for 7a beauty. Riding slice owns the
  live spine and replaces this rule. Record the threshold in the
  gate report so a missing worm far from spawn reads as expected.
- Fragment normalize calls: normalize(cameraPos - world) and
  normalize(vNormal) carry no length guard. Char fragment shares the
  pattern, risk stays low. Add wormSafeAxis style guard only if a
  gate shot shows a black or white pixel cluster on the hide.
- Right and up rows stay constant along the seeded sway. Frame
  ignores sway slope and terrain slope. Silhouette kinks stay small
  at sway amplitude 2.2 m over 63 m. Live spine slice owns frames.

## Gate screenshot needed

Player POV in Anthony Chrome, console open, after the fix diff:

1. Loading clears. Console zero WGSL errors, zero whenReady
   rejection, zero worm NaN warnings.
2. Spawn frame, zero input: worm head ahead right, mouth three-quarter
   toward camera, teeth pale inside dark funnel, lip band tight at
   rim, first grooves at even 1.35 m pitch from the head. Stretched
   head cone or double surface in the 8..14 m zone fails the gate
   and points at the placement fix.
3. Side view along body: ring plates read to mid body, belly buried
   line clean against sand, tail taper visible, hide darker than lit
   sand and warmer than shadowed dune faces. Grey plastic read fails.
4. Title wait 10 s, click, W 5 s: frame stays lit, worm parked and
   stable, zero smear, zero black frame. Re-tests the dt 0 guard.
5. Cast a spell beside the worm: amber light wraps the hide with no
   hard clipping. Proves the spell consumer entry.
6. Cast shadow absence recorded as expected in 7a. 7b gate judges it.

## Risks

- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common. Landed worm WGSL names carry worm prefix or
  plain safe names: mouthPart, effT, groovePhase, dust, ao. Grep new
  WGSL against the banned list before commit. Build success proves
  zero, Babylon compiles WGSL at runtime.
- Uniform drift: JS list, WGSL declarations, setters, addConsumers
  entry move together. Landed contract checks clean by reading.
  The fix diff adds zero uniforms, so drift risk stays near zero.
- Palette washout: hide values start dark per character lesson.
  Gate shot tunes numbers only, palette step rule.
- Seed lift 0.42 buries over half the tube. Beauty read may want
  more body above sand. One numeric line in seedSpine, own commit,
  after the gate shot.
- Spine sway with constant frame: ring planes stay vertical through
  the sine bend. Close side view may show slight shear. Accept in
  7a, live frame maths arrives with riding.

## Revert point

Last green gate: Steps 4a, 5, 6 passed Dec 20 19:19-19:22 HKT.
Step 4b scarf pushing, gate pending speed plus carve shots. Land 7a
after the 4b gate, own commit. Revert target: the 4b green commit,
named at integration. Worm files are additive. Wiring lines sit in
main.js import, construction, addConsumers entry, warmUp call,
update call, SNOWFLOW export, plus registry imports and two map
entries. Removing those lines restores prior behaviour with worm
files parked in tree. Emergency hide: mesh.isVisible false through
SNOWFLOW.worm.mesh in console.
