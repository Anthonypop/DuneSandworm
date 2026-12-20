# R8-023 Step 7a worm beauty: audit of live code plus smallest fix

Employee 23, topic 7a-worm-beauty. Note only. Zero source edits.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r7-031, r7-033, r7-035
7a notes. Original source read line by line for this topic:
src/vfx/surfWake.js, src/shaders/lib/wake.wgsl,
src/shaders/wake.vertex.wgsl, src/shaders/char.fragment.wgsl
uniform and shading sections, src/shaders/registry.js, src/main.js
construction, warm-up and loop sections.
Tree state at audit time, Dec 20 19:24 HKT: CEO wiring landed during
this round. src/worm/worm.js, src/worm/wormGeometry.js,
src/shaders/lib/worm.wgsl, worm.vertex.wgsl, worm.fragment.wgsl all
exist, registry entries exist, main.js constructs the worm, calls
registerPrepass, adds worm.material to spells.addConsumers, awaits
worm.warmUp, calls worm.update each frame. WORM_SHADOW and
WORM_PREPASS flags sit false, so 7b and 7c stay fenced off. Gate
shot still pending. This note audits that live code against the
original pattern and names the smallest fix before the gate.

## Teach-back: original mechanism being copied

- Wake spine, surfWake.js: SPINE_MAX 96 samples, SPINE_STEP 0.30 m,
  LIFE 0.88 s. Preallocated Float32Array fields, zero allocation per
  frame. Head sample rewrites each active frame and freezes after
  0.30 m of travel. The fresh live slot seeds by copying the frozen
  sample, so every frame holds a valid spine. _maybeRestart drops
  the spine after a gap over 0.25 s. _resolve walks newest first and
  writes a 96 by 3 RGBA float texture, nearest sampling, clamp wrap:
  row 0 position plus distance, row 1 right vector plus amplitudes,
  row 2 curls plus age. Hard choices resolve once on CPU. The shader
  reads numbers and places vertices.
- Right vector comes from heading trig: rx = cos(facing),
  rz = -sin(facing). Unit length by construction. Zero cross product
  with world up anywhere on the path. A breaching worm tangent runs
  near vertical, and cross(up, tangent) degenerates at exactly that
  moment. Stored trig frame is the load-bearing line to copy.
- lib/wake.wgsl: one shared include defines the surface for beauty,
  depth and prepass, so shadow shape equals drawn shape by
  construction. wakeSpine runs Catmull-Rom through four textureLoad
  reads with clamped neighbour indices. Count floors at max(count,
  2.0), so the parameter mapping never divides by a zero span.
- wake.vertex.wgsl: position attribute carries column, row, side.
  Real geometry comes from the texture. Every division floors its
  denominator with max(cols - 1.0, 1.0) style guards. Normal guard:
  select up vector when cross length falls under 1e-7, divide by
  max(length, 1e-8). Copy that guard shape for the worm.
- Material factory, surfWake.js _makeMaterial: ShaderMaterial,
  WGSL language, attributes list, uniforms list ending in
  SPELL_LIGHT_UNIFORMS spread, samplers bound once at construction
  (wakeTex, skyLUT, cascade0 to cascade2), backFaceCulling false.
  _pushUniforms sets every declared uniform each frame: cameraPos,
  sunDir, sunRadiance, shR, cascade matrices, splits, params,
  shadowTexel, shadowSoftness 1.5, shadowBias 0.018, fog terms,
  ambientIntensity, sssStrength. Uniform names, JS list and setters
  move as one contract. SNOWFLOW_NOTES freezes that coupling.
- warmUp lays a synthetic straight spine, uploads the texture,
  forces mesh visible, pushes uniforms, awaits whenReady per
  material with the mesh argument. Real triangles rasterise behind
  the loading screen. A WGSL compile error fails loading with a
  named label. Registry registration runs ahead of every material
  construction in main.js.
- Mesh flags: alwaysSelectAsActiveMesh true, isPickable false,
  freezeWorldMatrix, doNotSyncBoundingInfo true, metadata counts.
  CPU bounds would lie, so culling stays off.
- Character fragment shading terms to reuse: wrapDiffuse, GGX style
  specular, shIrradiance ambient times ambientIntensity, sunShadow
  PCSS lookup, spellLightingSurface gated on spellLightCount,
  applyAerial last. Slot albedo arrays indexed by aux material id.
- dt rule from the black scene: main.js still yields dt 0 under
  freezeTime. Clamp and damp pass NaN through forever. Every new
  system guards its own dt entry and divides by dt zero times.

## Live 7a code: what already matches

- Geometry: 63 m loft, RADIAL 28, LENGTH_SEGS 180, radius profile
  2.55 m at rim swelling to 2.75 m, tail point 0.02 m. Mouth funnel
  five rings to throat, three staggered teeth rows (26, 22, 18
  cones). Slots: 0 hide, 1 lip, 2 mouth, 3 teeth. aux carries slot
  plus baked ao, wormData carries spineT, arc metres, angle, radius.
  About 10,370 triangles, one draw. Mesh flag quartet present.
- Spine texture 96 by 4: row 0 xyz plus arc, row 1 right xyz plus
  radiusScale, row 2 up xyz plus mouth01, row 3 reserved zeros.
  Nearest, clamp wrap. Seeded straight-ish parked spine with a sine
  bend of 2.2 m, centre height terrain plus radius times 0.42, so
  the belly sits sunk in sand and the back rides clear.
- Fragment: slot albedo array with roughness in alpha, ring groove
  darkening keyed on arc over 1.35 m pitch with dpdx footprint fade,
  sand dusting on up-facing hide, darker belly, wrap diffuse,
  specular, SH ambient plus up bounce, mouth ember term, spell
  lights, aerial last. Palette values match r7-031 starting values:
  hide 0.055/0.038/0.026 rough 0.86, lip 0.085/0.052/0.034 rough
  0.72, mouth 0.030/0.012/0.010 rough 0.95, teeth
  0.320/0.290/0.240 rough 0.55.
- Uniform contract checks clean by inspection: JS list, vertex and
  fragment declarations, sync setters, addConsumers entry all carry
  the same names. Spell light trio landed whole. Samplers wormTex,
  skyLUT, cascade0 to cascade2 bound at construction.
- Flags keep 7b and 7c out: shadow caster registration and prepass
  registration both skip while flags sit false. Beauty judges alone.

## Defect proven by maths: head fold from local z double count

lib/worm.wgsl wormSkinPoint adds fwd times zLocal, where zLocal =
clamp(localPos.z, -6.0, 0.5), gated by step(spineT, 0.12). Body
loft vertices carry localPos.z = -arc and spineT = arc / 63. The
spine centre already sits arc metres behind the head. Adding
zLocal counts arc a second time across the head section:

- arc 1.2 m: centre 1.2 back plus zLocal -1.2 gives 2.4 m back.
- arc 6.0 m: centre 6.0 back plus zLocal -6.0 gives 12.0 m back.
- arc 7.56 m (spineT 0.12): centre 7.56 plus zLocal -6.0 gives
  13.56 m back.
- arc 7.7 m: step gate closes, centre alone gives 7.7 m back.

The tube stretches to 13.56 m at the gate edge, then snaps forward
about 5.9 m in one ring step. Result: a folded, doubled head
section with rings piled over the trunk. Mouth funnel and teeth
need the local z term, since their depth lives in localPos.z.
Body and lip slots need zero local z term, since spineT already
places them. Gate shot would judge this fold as a beauty fault.
Fix before the gate, values below.

Second proven issue, placement: seedSpine puts the head 20 m ahead
and 7 m right of spawn, worm forward equal to player facing, mouth
plane facing away from the player. Teeth and throat sit occluded
behind the head tube in the spawn frame. r7-031 gate criteria ask
for teeth pale against mouth and throat depth readable at spawn.
Current placement fails that item by construction, ahead of any
screenshot.

## Exact smallest next diff

One commit, three files, 7a beauty only. Zero palette change, zero
sun or exposure change, zero flag change.

1. src/shaders/lib/worm.wgsl, wormSkinPoint gains a matId input:
   - Signature: wormSkinPoint(wormTex, wormCount, spineT, localPos,
     matId).
   - Inside: let mouthPart = matId > 1.5;
     let effT = select(spineT, 0.0, mouthPart);
     Use effT for fcol and centre lookup, so mouth funnel and teeth
     anchor at the head station and local z alone sets their depth.
   - z term: let zLocal = select(0.0, clamp(localPos.z, -6.0, 0.5),
     mouthPart); then centre + right and up terms + fwd * zLocal.
     The step(spineT, 0.12) gate leaves the file entirely.
2. src/shaders/worm.vertex.wgsl, one line: pass vertexInputs.aux.x
   as the new matId argument.
3. src/worm/worm.js seedSpine placement values only:
   - Worm forward wfx = -0.8 * fx + 0.6 * rx,
     wfz = -0.8 * fz + 0.6 * rz. Unit length, since f and r form an
     orthonormal pair. Mouth faces back toward spawn at a three
     quarter angle. Dot with head-to-player direction works out
     near 0.47, teeth and throat read in the spawn frame.
   - Worm right wrx = wfz, wrz = -wfx, same trig shape as the wake.
   - Head hx = px + fx * 15 + rx * 7, hz = pz + fz * 15 + rz * 7.
   - Spine point x = hx - wfx * arc + sin(t * 5.2) * 2.2 * wrx,
     z = hz - wfz * arc + sin(t * 5.2) * 2.2 * wrz. Body runs
     diagonally across the front view, crossing centre near 24 m
     ahead, tail ending far left ahead near 65 m forward, 31 m left.
   - Row 1 stores wrx, 0, wrz, 1. Row 2 up stays 0, 1, 0.
   - Centre height rule stays terrain plus radius times 0.42.
     Lower rim stays sunk, reads as emerging from sand. Gate judges.
4. Same commit, one line in worm.fragment.wgsl groove term:
   smoothstep(0.42, 0.18, groovePhase) becomes
   1.0 - smoothstep(0.18, 0.42, groovePhase). WGSL spec leaves
   reversed edges undefined. Original spray shader carries one
   reversed call and Chrome handles it, still, the safe form costs
   zero and removes a driver variance risk on the hero surface.

Held for later slices: Catmull-Rom spine smoothing (linear mix over
0.66 m stations with a gentle sine bend reads fine parked), spell
light tuning, groove normal tilt, mouth animation, live bend.

## Spine NaN guard design, mandatory, live code checked

Guard rules, each verified against live worm.js and lib/worm.wgsl:

1. Seed before upload. warmUp calls seedSpine, then _upload, then
   sync, then whenReady. Texture holds authored finite data before
   any frame reads it. Constructor leaves mesh invisible until the
   first successful upload. Matches wake warmUp order.
2. Whole-texture finite scan at the upload choke point. _scanFinite
   walks all 96 by 4 by 4 floats. _upload reseeds once on a bad
   value, rescans, and on a second failure hides the mesh and warns
   once with the index. A poisoned sample can never reach the GPU,
   and the failure mode is an invisible worm over a lit scene.
3. dt discipline. update returns through sync alone when dt is
   non-finite or dt <= 0. simDt clamps to 0.0001..0.1 and feeds
   wormTime only. Zero divisions by dt in the module. freezeTime
   and title frames stay clean, the original black-scene fault site.
4. Controller reads validated. seedSpine guards facing, position x
   and z, and terrain heightAt result with Number.isFinite, with
   authored fallbacks (fx 0, fz 1, origin, player y, then 0).
   update validates position, facing and speed before the teleport
   test. A NaN controller leaves the parked spine untouched.
5. Teleport guard. Head farther than 400 m from the player reseeds
   and re-uploads. Path resets in later slices reuse this rule with
   a tighter radius once the head moves under its own power.
6. Shader length floors. wormSafeAxis returns an authored fallback
   under length 1e-7 and divides by max(length, 1e-8), wake guard
   shape copied. Denominator max(wormCount - 1.0, 1.0). Radius
   scale clamps to 0.05..2.0. Station index clamps to 0..95.
   Fragment pow base clamps through NdotH clamp 0..1, NdotV floors
   at 1e-4, groove divides by constant 1.35.
7. Stored frame, zero cross with world up for right and up. Right
   and up arrive from the texture as authored trig values. fwd =
   cross(right, up) stays unit while right stays horizontal, and
   wormSafeAxis covers the degenerate case with a +Z fallback.
   Breach work in later slices must keep right parallel-transported
   on CPU and stored, per r7-033 guard G3.
8. One gap worth closing in the same commit, two lines in update:
   copy cameraPos only when all three components pass
   Number.isFinite. Wake shares this exposure, worm closes it
   cheaply since sync pushes cameraPos into fresnel and aerial
   terms every frame. warmUp also pushes cameraPos from the zero
   vector today; passing rig.camera.position into worm.warmUp from
   main.js removes wrong shading through the warm frames, r7-035
   audit point. Compile succeeds either way, so only the gate
   console and first frame would ever show it.

Clamp warning carried from r7-033: WGSL clamp and JS clamp helpers
pass NaN through unchanged. Every clamp in worm code sits downstream
of the finite scan or on authored constants. Keep that order in
every later slice. Sanitise at write time, clamp after.

## Gate screenshot needed

Player POV in Anthony Chrome on the live link, console open.
Build success and HUD state count for zero.

1. Spawn frame before input: dunes, golden ridges, sky, hooded
   character, worm head right of centre with mouth angled toward
   camera, body crossing the front view. No black region, loading
   cleared, console free of WGSL errors and worm NaN warnings.
2. Head read: lip band distinct from hide, mouth interior dark with
   throat depth, teeth pale against mouth, head section smooth with
   zero fold, zero doubled rings, zero snap seam near arc 7.5 m.
3. Body read: ring plates separate along the trunk, belly darker
   than back, sand dusting on top, hide darker than lit sand and
   warmer than shadowed dune faces. Grey plastic read fails.
4. Title wait 10 seconds, click, W for 5 seconds: frame stays lit,
   worm stays parked and stable, track forms, zero smear. This
   re-tests the dt 0 guard at the original fault site.
5. Orbit camera full circle: body drawn at every angle, seam line
   invisible, grooves hold steady at rest, tail point clean.
6. Cast one amber ability near the worm: spell light lands on hide
   through the consumer entry, no hard clipping on the lip.

Shadow absence on sand is expected in 7a and passes. Prepass
effects on TAA belong to the 7c gate.

## Risks

- Mouth framing after the placement change: body crossing centre
  near 24 m ahead could crowd the surf line in the spawn frame.
  Gate shot decides; tuning stays numeric offsets in seedSpine.
- Linear spine mix plus constant right and up: rings shear a few
  degrees on the sine bend. Parked read should hold. Live bend
  slice owns tangent frames if the gate shows ellipse sections.
- Palette washout under AgX: hide albedo sits dark by design.
  Tuning commits stay numeric-only, palette step rule.
- Reserved WGSL words: live worm WGSL checked, zero banned
  identifiers (patch, filter, pass, sample, type, match, move,
  final, common). New matId name stays safe. Keep grep in review.
- Uniform drift in 7b: _makeDepthMaterial already references a
  wormDepth vertex shader absent from registry.js. Flipping
  WORM_SHADOW ahead of registry entries repeats the missing-effect
  failure. Registry lines land in the same commit as the flag flip.
- Unused uniforms wormTime in vertex stage and sssStrength in
  fragment stage: setters run each frame, harmless today. Later
  slices either use them or drop them from all three places at once.
- Tail past cascade range and groove aliasing at range: judged in
  7b and max-shader slices, footprint fade already guards grooves.

## Revert point

Revert target: last green screenshot commit ahead of 7a, recorded by
hash in the 7a commit message at push time. Steps 4a, 5, 6 passed
the gate Dec 20 19:19-19:22 HKT, 4b gate pending at audit time, so
CEO names the exact hash when 7a pushes. Revert is one git revert
of the 7a commit; worm files sit unreferenced after revert and
earlier steps keep their green state. Emergency hide ahead of any
revert: SNOWFLOW.worm.mesh.isVisible = false in console sticks,
since sync never re-enables visibility and only a reseed uploads
again. Scene stays lit with the worm hidden, which separates worm
faults from scene faults in one step.

## Recommendation

Ship the three-file fix (local z gated by slot, mouth angled toward
spawn, groove smoothstep safe form, plus the two-line cameraPos
guard) as the 7a commit, then run the six-shot gate. Beauty quality
gets judged on a correct head shape, and 7b shadow work starts from
a proven silhouette.
