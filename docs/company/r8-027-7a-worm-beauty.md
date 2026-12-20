# R8 027 Step 7a worm beauty

Employee 27, topic 7a-worm-beauty. Note only. Zero source edits.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-031 to r7-040 heads,
src/vfx/surfWake.js, src/character/character.js wiring,
src/shaders/registry.js, src/main.js, plus the prepared worm files
src/worm/worm.js, src/worm/wormGeometry.js, src/shaders/lib/worm.wgsl,
src/shaders/worm.vertex.wgsl, src/shaders/worm.fragment.wgsl.
Tree state at read time: CEO has 7a wiring prepared in the working
tree, flags WORM_SHADOW false and WORM_PREPASS false. Gate pending.

## Teach-back: original mechanism this copies

- Wake spine pattern, surfWake.js: CPU owns a spine history in
  preallocated Float32Array fields. GPU gets one RawTexture, RGBA
  float, nearest sampling, clamp wrap. Static lattice mesh stays
  fixed. Vertex shader reads the texture and places every vertex.
  One shared WGSL include defines the surface, so beauty, depth and
  prepass agree by construction.
- Material pattern, character.js and surfWake.js: ShaderMaterial
  with WGSL language, explicit attributes list, explicit uniforms
  list ending in SPELL_LIGHT_UNIFORMS spread, samplers list,
  backFaceCulling false for open surfaces, textures bound once at
  construction, per-frame uniform push in one sync place.
- Boot pattern, main.js: every system gets warmUp with whenReady
  behind the loading screen. New material with zero warm-up was
  root cause 3 in the black scene audit.
- Registry pattern: lib files go in INCLUDES under a snow name,
  whole shaders go in SHADERS as nameVertexShader and
  namePixelShader. Uniform names in WGSL must match the JS list
  and the setters, per SNOWFLOW_NOTES frozen rules.
- dt rule: never feed dt 0 into damp or division. Clamp and damp
  pass NaN through forever. One bad float in a spine texture
  poisons every vertex that reads it, then TAA and bloom spread it.

## Audit of prepared 7a

Good, keep as is:

- Registry entries snowWorm, wormVertexShader, wormPixelShader
  follow the original pattern exactly.
- Material uniforms, samplers and attributes match the WGSL
  declarations. Spell light names match SPELL_LIGHT_UNIFORMS.
  Fragment helper calls sunShadow, wrapDiffuse, shIrradiance,
  spellLightingSurface and applyAerial match char.fragment.wgsl
  call shapes and lib signatures.
- main.js wiring mirrors wake: construct after wake, add material
  to spells.addConsumers, await worm.warmUp in boot, update in
  frame loop, expose on SNOWFLOW handle.
- Geometry: 63 m loft, 28 radial, 180 length segs, mouth funnel,
  three tooth rows, material slots 0 hide, 1 lip, 2 throat,
  3 teeth in aux.x, baked AO in aux.y, arc metres in wormData.y.
- Spine seed parks the head 20 m ahead and 7 m right of spawn,
  body trailing behind facing with a sine bend. Right vector
  rx equals cos facing, rz equals minus sin facing, same as
  controller.js line 148. Mouth faces along player facing.

Defect, proven by arithmetic, fix before gate:

- lib/worm.wgsl wormSkinPoint adds localPos.z along fwd for
  spineT up to 0.12. Body vertices already sit on spine stations,
  and body local z equals minus arc. The term counts arc twice.
  Arc 3 m: station 3 m behind head, plus z term 3 m, total 6 m.
  Arc 6 m: station 6 m, plus clamped z term 6 m, total 12 m.
  Arc 7.56 m: total 13.56 m. Arc 7.6 m: step term turns off,
  total 7.6 m. Result: neck stretches to double length, then
  snaps back with a fold near arc 7.6 m. Screenshot gate will
  read this as a kinked, overlapping neck.
- Mouth and teeth need the z term. Their arc encoding differs:
  mouth arc equals minus z times 0.4, teeth arc is 0.3 or 0.5.
  One formula serves all three cases: zLocal equals localPos.z
  plus arc. Body gives 0. Mouth throat z minus 5.4, arc 2.16,
  gives minus 3.24, station 2.16 behind head, total 5.4 behind
  head, exact. Tooth tip z minus 1.1, arc 0.5, gives minus 0.6,
  total 1.1 behind head, exact.

## Exact smallest next diff

File 1: src/shaders/lib/worm.wgsl, inside wormSkinPoint.
Replace the zLocal lines with:

    let arcM = clamp(spineT, 0.0, 1.0) * 63.0;
    let zLocal = clamp(localPos.z + arcM, -6.0, 0.5);
    return centre + right * localPos.x * scale
        + up * localPos.y * scale + fwd * zLocal;

The step factor goes away. Body z term is zero everywhere, mouth
and teeth live at spineT under 0.04, so no snap line remains.
63.0 mirrors WORM_LENGTH in wormGeometry.js. Add a comment
naming that coupling, same style as wake spine constants.

File 2: src/worm/worm.js, one line in update. Guard cameraPos
before copyFrom, same finite test as controller reads:

    if (cameraPos && Number.isFinite(cameraPos.x)
        && Number.isFinite(cameraPos.y)
        && Number.isFinite(cameraPos.z)) {
        this._camPos.copyFrom(cameraPos);
    }

Reason: cameraPos feeds fragment view vector. A NaN camera frame
writes NaN into worm pixels and post spreads it. Current code
copies with zero finite check.

Zero other changes. Shadow flag and prepass flag stay false.
Albedo values stay. Seed placement stays.

## Spine NaN guard design, as prepared, keep

1. dt guard: non-finite or zero dt skips integration, still syncs
   uniforms. simDt clamped to 0.0001 to 0.1. Time only grows by
   clamped steps.
2. Input guard: controller position, facing and speed all pass
   Number.isFinite before any history write. seedSpine falls back
   to origin and facing 0 on bad reads. heightAt result gets a
   finite test with player height, then 0, as fallbacks.
3. Upload guard: _scanFinite walks all 1536 texData floats before
   dataTex.update. Bad value triggers one reseed and rescan.
   Still bad hides the mesh and warns once. Bad data never
   reaches the GPU texture.
4. Shader guard: wormSafeAxis returns a fixed fallback axis when
   length under 1e-7, division uses max length 1e-8. wormCount
   denominator uses max count minus 1, floor 1. Column index
   clamps 0 to 95. Radius scale clamps 0.05 to 2.0.
5. Teleport guard: player over 400 m from parked head reseeds
   the spine near the player, through the same upload guard.
6. Warm-up guard: warmUp seeds, uploads and syncs before
   whenReady, so first compile sees a valid spine texture behind
   the loading screen.

Gap closed by File 2 above: cameraPos finite check. Remaining
trusted inputs: sky sunDir, sunRadiance, sh, shadow matrices.
Those feed every material already, worm adds zero new exposure.

## Gate screenshots needed

Player POV in Anthony Chrome, live link, after the two-file diff:

1. Spawn frame, no input: character centre, worm body right of
   frame, head ahead, neck smooth with zero fold, scene lit.
2. Ride forward past the head, turn back: mouth rim, throat and
   tooth rows visible, lip paler than hide, grooves read along
   the body, belly sunk in sand with zero floating edge.
3. Side view at distance: full 63 m body, sine bend, tail tip
   touching sand, dusting on top of hide, zero black pixels,
   zero smear.
4. Cast Surge and Blow near the body: spell light wraps the hide,
   amber stays under hard clipping, same watch item as Step 6.
5. Console: zero WGSL errors, zero whenReady timeout, zero worm
   spine warnings.

Fail action: revert the 7a commit only, keep flags false, report
shot plus console text. Slices 7b and 7c wait for a green 7a.

## Risks

- Centre-line height sampling: spine y comes from terrain height
  at the centre, tube radius 2.55 m at head, centre sunk at
  radius times 0.42. On a cross slope one flank can float while
  the other buries deep. Gate shot 2 decides. Fix later with
  wider height sampling if the shot shows it.
- Tail float: seed radius formula gives tail centre 0.27 m over
  terrain while profile tail radius is 0.02 m. Tip may hover.
  Small value tweak in seedSpine if shot 3 shows it.
- Mouth faces away from spawn view. First impression is flank
  and back of head. Gate shot 2 covers the mouth. Riding step
  owns final framing.
- Prepass off until 7c: DoF and SSR depth miss the worm. Soft
  focus near the body may look off in stills. Known, scheduled.
- Shadow cast off until 7b: worm receives shadow, casts none.
  Body may look pasted on bright sand. Known, scheduled.
- Teleport reseed at 400 m: long ride away makes the worm jump
  near the player. Fine for parked beauty, revisit at riding.

## Revert point

Green base: Steps 4a, 5, 6 gate PASSED Dec 20 19:19 to 19:22
HKT, Step 4b pushing with gate pending. Worm files are additive
plus four small main.js and registry touches. Revert of the 7a
commit restores the green tree. Fast kill switch inside 7a:
worm.mesh.isVisible false plus removal of the worm.update line
in main.js parks the system with zero scene change.

Top recommendation: apply the zLocal arc fix in lib/worm.wgsl
before any gate shot, since the neck fold is proven by
arithmetic and will fail the beauty gate as built.
