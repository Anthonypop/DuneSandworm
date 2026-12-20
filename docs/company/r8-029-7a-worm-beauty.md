# R8 029 Step 7a worm beauty

Role: employee 29, topic 7a-worm-beauty. Note only. Zero source edits.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-031/035/040 7a notes,
src/vfx/surfWake.js, src/character/controller.js facing lines,
src/spells/spellLights.js, and the prepared worm files in tree:
src/worm/worm.js, src/worm/wormGeometry.js, src/shaders/worm.vertex.wgsl,
src/shaders/worm.fragment.wgsl, src/shaders/lib/worm.wgsl,
plus registry.js and main.js wiring lines.

Tree state at read time: 7a is already wired. main.js creates Sandworm,
calls registerPrepass, adds worm.material to spell light consumers, awaits
worm.warmUp, calls worm.update each frame. Flags WORM_SHADOW and
WORM_PREPASS sit false, so 7b and 7c stay parked. Gate still needs shots.

## Teach-back: original mechanism

- Wake spine pattern, surfWake.js: SPINE_MAX 96 samples, SPINE_STEP 0.30 m.
  Spine history lives in preallocated Float32Array fields. GPU side is one
  RawTexture RGBA float, 96 by 3, nearest sampling, clamp wrap. Static
  lattice mesh, renderingGroupId 1, invisible at birth.
- CPU resolves hard choices at lay time in _resolve and writes texture rows.
  Shader reads numbers and places vertices. One shared include,
  lib/wake.wgsl, defines the surface for beauty, depth, prepass.
- Material pattern: ShaderMaterial, WGSL, attributes list, uniforms list
  ending in SPELL_LIGHT_UNIFORMS spread, samplers bound once at build,
  backFaceCulling false for a sheet seen from both sides.
- Uniform push pattern: _pushUniforms sets cameraPos, count, time, sunDir,
  sunRadiance, shR, cascade matrices via bindMatrixArray, splits, params,
  shadow texel/softness/bias, fog set, ambient, sss. Depth and prepass
  materials get count and time too.
- warmUp pattern: whenReady per material behind the loading screen.
  SNOWFLOW_NOTES rule: every new material gets warmUp whenReady, every new
  uniform gets a JS list entry plus a setter.
- Facing convention, controller.js: fx = sin(facing), fz = cos(facing),
  right = (cos(facing), -sin(facing)). Wake _writeHead uses the same pair.
- Spell lights: four pooled slots. Consumer materials declare
  spellLightPos, spellLightCol, spellLightCount. SpellSystem applies the
  pool to every consumer each frame. A material missing from the consumer
  list gets stale zeros.

Prepared 7a follows this pattern well: 96 by 4 spine texture, rows centre,
right, up, reserved. Parked seeded spine, head 20 m ahead plus 7 m right of
spawn, body trailing 63 m with a sine curve. Geometry loft 28 radial by 180
length rings, radius profile 2.55 m at mouth tapering to 0.02 m at tail,
mouth funnel, three tooth rows. Fragment: four albedo slots hide, lip,
throat, teeth, groove darkening per 1.35 m arc, sand dusting on up faces,
wrap diffuse, sun shadow lookup, SH ambient, spell lights, aerial fog.

## Defect found by reading: head fold

lib/worm.wgsl wormSkinPoint adds fwd * zLocal * step(spineT, 0.12), with
zLocal = clamp(localPos.z, -6.0, 0.5). Comment says local z carries mouth
and teeth depth near the head. Body loft vertices carry local z = -arc.
Spine centre already sits arc metres behind the head. Adding local z again
double counts arc for every body ring inside spineT 0.12:

- arc 0 m: centre 0, z add 0, drawn 0 m behind head. Good.
- arc 3.5 m: centre 3.5, z add -3.5, drawn 7.0 m behind head.
- arc 6.0 m: centre 6.0, z add -6.0, drawn 12.0 m behind head.
- arc 7.56 m: spineT passes 0.12, step turns off, drawn 7.56 m behind head.

Rings from arc 3.8 m to 7.56 m fold back over rings behind them. Expect a
pinched, doubled neck band near the head in the gate shot. Mouth funnel and
teeth vertices carry arc near 0 with real local z depth, so they need the
z add. Body rings need z add zero.

## Exact smallest next diff

Three small edits, one commit, before the 7a gate push.

1. src/worm/wormGeometry.js, body loft push call only:
   change position z from -arc to 0.
   Line shape: row.push(push(cx * r, cy * r, 0, cx, cy, 0, ...)).
   Arc stays in uv.y and wormData.y. Mouth and teeth pushes keep real z.
   This kills the fold with one value change and keeps the shader as is.
2. src/shaders/lib/worm.wgsl, wormSafeAxis guard:
   change if (l < 1e-7) to if (!(l >= 1e-7)).
   Reason in NaN section below.
3. src/worm/worm.js, update camera copy:
   copy cameraPos only when x, y, z all pass Number.isFinite.
   Keep the last good camera position otherwise.

Values frozen in this diff: spine seed offsets 20 and 7, length 63,
stations 96, albedo array, groove period 1.35, sun, exposure, fog set.
Shadow and prepass flags stay false. Those belong to 7b and 7c.

Optional same-commit tidy, CEO call: worm.fragment groove uses
smoothstep(0.42, 0.18, groovePhase) with reversed edges. Spray fragment
already ships a reversed smoothstep, so it runs. Spec-clean form:
1.0 - smoothstep(0.18, 0.42, groovePhase). Zero visual change expected.

## Spine NaN guard design

Current guard in worm.js is strong on CPU. Keep it. Layers:

- Rule 1, dt: update skips integration on non-finite or zero dt, still
  syncs uniforms. simDt clamps to 0.0001..0.1. Matches SNOWFLOW_NOTES dt
  rule: never feed dt 0 into damp or division.
- Rule 2, inputs: seedSpine defaults facing to (0, 1) and position to
  (0, 0) on non-finite reads. heightAt result falls back to controller y,
  then 0. Right vector matches controller convention, unit length by
  construction.
- Rule 3, teleport: head distance over 400 m reseeds the spine.
- Rule 4, upload scan: _scanFinite walks all 1536 texture floats before
  every upload. One bad value triggers one reseed plus rescan. Still bad:
  mesh hidden, one console warn, upload skipped. Bad data never reaches
  the GPU texture. This is the load-bearing guard.
- Rule 5, GPU axis guard: wormSafeAxis returns fallback for short axes.
  Gap: length of a NaN vector is NaN, and NaN < 1e-7 is false, so NaN axes
  pass through today. Edit 2 above closes it: !(l >= 1e-7) catches short
  and NaN lengths in one test.
- Rule 6, count: wormCount is the STATIONS constant 96, set in sync.
  Shader denom max(wormCount - 1.0, 1.0) stays finite. Column clamp
  0..95 in wormStation keeps textureLoad in range. spineT comes from
  geometry wormData.x, finite by construction, clamped 0..1.
- Rule 7, scale: radiusScale row value is 1 at seed, shader clamps
  0.05..2.0. Clamp of NaN stays undefined in WGSL, so rule 4 scan carries
  this case. CPU scan first, GPU clamp second, in that order.
- Rule 8, camera: edit 3 above. A NaN cameraPos today gives NaN
  vViewDist and NaN fragment colour on the worm only. Vertex world stays
  finite, so the scene survives, worm turns black or vanishes.

Warm-up order check: worm.warmUp seeds, uploads, syncs, then whenReady.
First frame already holds a valid spine. Good.

## Gate screenshot needed

Player POV in Anthony Chrome on the live link, after the fold fix push:

1. Spawn frame after loading: worm visible ahead-right, lit scene, no
   black canvas, console clean.
2. Neck close shot: ride toward the head, side view of arc 0..10 m.
   Pass mark: smooth taper, zero doubled band, zero pinch at 7.5 m.
3. Mouth shot: approach the head from front-side. Pass mark: funnel dark
   inside, three tooth rows read, lip paler than hide.
4. Full side profile: grooves read along the body, tail tapers to a point,
   belly sits in the sand with top half proud of the surface.
5. Cast Surge or Blow beside the body: amber spell light lands on hide.
6. Console: zero WGSL errors, zero whenReady timeout, zero worm warn.

## Risks

- Hide albedo 0.055, 0.038, 0.026 is very dark under AgX. Dusting mix to
  0.16 lifts up faces only. Flank in shadow may read near black. Gate
  shot 4 decides. Fix later by palette values only, own commit.
- Tail lift: seed y adds radius * 0.42 with radius 2.6 * (1 - t * 0.75).
  At tail that lift is 0.27 m while true profile radius is 0.02 m. Tail
  tip floats about 0.25 m over local sand. Small, visible in profile shot.
- Curve skew: sine offset bends the centre line, right and up stay fixed
  seed axes. Rings sit slightly off perpendicular on bends. Amplitude
  2.2 m over 63 m keeps skew mild. Riding step will need true frames.
- Mouth faces away from spawn, along controller facing. Spawn shot shows
  head back and flank. Mouth proof needs the approach shot, item 3.
- Body crosses 7 m beside spawn and trails past the player start. Player
  can ride through the tube in 7a. Collision belongs to riding, Step 8.
- No cast shadow and no prepass yet by design. Worm may look pasted on
  sand and TAA may smear its edge. 7b and 7c own those fixes, in order.
- sssStrength uniform is declared and set, fragment never reads it.
  Harmless. Leave it for a later skin pass or drop it in 7b tidy.

## Revert point

Green base: Steps 4a, 5, 6 gate PASSED Dec 20 19:19-19:22 HKT. Step 4b
pushing, gate pending. Worm files plus main.js and registry.js wiring form
the 7a commit. Revert that one commit to restore the 4b state. Fast kill
switch inside the tree: mesh.isVisible = false in worm update, or drop the
worm.update line in main.js. Scene code outside worm stays untouched.

Top recommendation: fix the body local z fold first, one value in
wormGeometry.js, then take the neck close shot before any palette tuning.
