# r8-022 Step 7a worm beauty

Role: employee 22, topic 7a-worm-beauty. Note only. Zero source edits.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-040-7a-worm-beauty.md, plus
original src/vfx/surfWake.js, src/shaders/lib/wake.wgsl,
src/character/build.js, src/character/character.js,
src/shaders/char.vertex.wgsl, src/shaders/char.fragment.wgsl,
src/shaders/registry.js, src/main.js.
Also read prepared worm files now in tree: src/worm/wormGeometry.js,
src/worm/worm.js, src/shaders/lib/worm.wgsl, src/shaders/worm.vertex.wgsl,
src/shaders/worm.fragment.wgsl. Main and registry already wire them.
Gate state: Steps 4a, 5, 6 passed Dec 20 19:19 to 19:22 HKT. Step 4b
scarf gate still pending. Land 7a after 4b gate, own commit, own gate.

## Top finding

Prepared 7a has one geometry bug. Fix it before the screenshot gate.
Body local z and spine arc both move each ring backward. Head section
stretches to double length, then folds over itself near arc 8 m.
Proof table sits below. Fix is three small value edits in one file.

## Teach-back: original mechanism

Wake spine, src/vfx/surfWake.js:
- SPINE_MAX 96, SPINE_STEP 0.30 m, LIFE 0.88 s, BOW_LEAD 0.55 m.
- Spine lives in preallocated Float32Array channels. Live head rewrites
  each active frame. Head freezes into history after 0.30 m travel.
  Fresh live sample seeds from frozen sample. Zero allocation per frame.
- CPU resolves facts, ships one 96 by 3 float data texture. Vertex
  shader places static lattice from texture. Shader reads answers.
  Shader never re-decides carve.
- buildLattice sets identity quartet: alwaysSelectAsActiveMesh,
  isPickable false, freezeWorldMatrix, doNotSyncBoundingInfo true.
  Counts go in mesh.metadata. Rendering group 1.
- warmUp lays synthetic 24 sample spine, sets mesh visible, pushes
  uniforms, calls whenReady per material. Compile happens behind
  loading screen with real triangles.
- lib/wake.wgsl wakePoint is one shared surface definition for beauty,
  depth, prepass. Shadow shape matches drawn shape.

Character geometry, src/character/build.js plus character.js:
- Builder vert() pushes pos, nrm, uv, aux, bone data in one call.
  Rows stay in step. Tables in, geometry out.
- aux carries slot id plus baked occlusion. One fragment shader paints
  every slot. UVs carry metres of surface, so shader scale stays real.
- computeNormals is area weighted, length guard uses `|| 1`.
- Materials are custom ShaderMaterial, WGSL language, exact attribute,
  uniform, sampler lists, backFaceCulling false, samplers bound once,
  rendering group 1. Scene holds zero stock lights. Stock material
  would compile inside render frames with no whenReady gate.
- warmUp calls whenReady for body, cloth, fur, depth, prepass.
- Registry maps libraries to include names, whole shaders to
  nameVertexShader and namePixelShader. registerShaders runs before
  every material.

## Prepared 7a state, as read

- Geometry: WORM_LENGTH 63, RADIAL 28, LENGTH_SEGS 180. Body loft
  181 rows by 29 verts, mouth funnel 5 rows, teeth 66 cones.
  Total 5,592 verts, 10,370 triangles. Radius profile mouth 2.55,
  lip 2.75 at arc 1.2, arc 12 radius 2.30, arc 38 radius 1.65,
  tail 0.02 at arc 63. Slots: 0 hide, 1 lip arc under 1.4,
  2 mouth, 3 teeth. aux.y baked occlusion. wormData is arc fraction,
  arc metres, angle, radius.
- Spine: STATIONS 96, texture 96 by 4. Row 0 centre xyz plus arc.
  Row 1 right xyz plus radius scale 1. Row 2 up xyz plus mouth flag 0.
  Row 3 zeros. Seed parks head 20 m ahead plus 7 m right of spawn,
  body trails behind facing with sine side offset 2.2 m, centre lift
  radius estimate times 0.42, so belly sits buried in sand.
- Material: custom WGSL, group 1, identity quartet in geometry,
  spell light consumer added in main, shadow flag false, prepass
  flag false. Albedo rows: hide 0.055, 0.038, 0.026, rough 0.86;
  lip 0.085, 0.052, 0.034, rough 0.72; mouth 0.030, 0.012, 0.010,
  rough 0.95; teeth 0.320, 0.290, 0.240, rough 0.55.
- Fragment: groove darkening from fract(arc / 1.35), footprint fade,
  sand dust on up facing hide, sun wrap diffuse 0.22, spec, SH ambient,
  shadow receive, spell lights, aerial fog. Same shared includes and
  uniform shape as char.fragment.wgsl. Shadow receive values copy wake:
  shadowSoftness 1.5, shadowBias 0.018.
- Scope held: WORM_SHADOW false for 7b, WORM_PREPASS false for 7c.
  Depth and prepass maker methods name wormDepth and wormPrepass
  shaders. Those shaders do not exist yet. Flags stay false until
  7b and 7c add shader files plus registry entries plus warmUp lines
  in the same commit as each flag flip.

## Defect proof: head stretch plus fold

lib/worm.wgsl wormSkinPoint:
centre comes from spine at spineT = arc / 63, centre sits arc metres
behind head. Then code adds fwd times zLocal times step(spineT, 0.12).
Body local z equals minus arc. Both terms point backward.

Net distance behind head, straight spine maths:
- arc 0: net 0
- arc 1.2: net 2.4
- arc 3: net 6
- arc 6: net 12
- arc 7.56: net 13.56, step still 1 at spineT 0.12
- arc 8: net 8, step turns 0 past spineT 0.12
- arc 12: net 12
- arc 63: net 63

Rings arc 0 to 7.56 spread across 13.56 m. Rings arc 8 to 13.56 then
land on the same ground again. Neck reads stretched, doubled, folded.
Grooves key on arc, so groove spacing also doubles across head section.
Mouth funnel has same double count at smaller scale: station arc equals
minus z times 0.4, plus zLocal equals z, total depth 1.4 times z.
Throat z minus 5.4 lands 7.56 m behind rim. Teeth land 0.3 to 0.5 m
deeper than authored z.

## Exact smallest next diff

One file: src/worm/wormGeometry.js. Three value edits. Zero shader
edits, zero main edits, zero registry edits.

1. Body loft push, local z value: change `-arc` to `0`.
   Line shape: `row.push(push(cx * r, cy * r, 0, cx, cy, 0, ...`
   Spine station alone places each ring. Net distance equals arc
   at every station. step term adds zero for body rings.
2. Mouth funnel push, arc value: change `Math.max(0, -z * 0.4)` to `0`.
   Mouth verts sit on station 0, rim centre. zLocal gives exact
   funnel depth, 0 at rim to minus 5.4 at throat.
3. Teeth pushes, arc values: change `0.3` to `0` on both base verts,
   change `0.5` to `0` on tip vert. Teeth sit on station 0.
   Authored z gives exact tooth depth per row: rows at z minus 0.25,
   minus 1.15, minus 2.1, lengths 0.85, 0.65, 0.48.

Keep uv values, aux values, angle, radius as authored. Groove arc in
wormData.y stays real arc for body slot 0. Mouth and teeth slots skip
groove code, so arc 0 there costs nothing.

Plus one guard line in src/worm/worm.js update():
replace `if (cameraPos) this._camPos.copyFrom(cameraPos);` with a
finite check on cameraPos.x, cameraPos.y, cameraPos.z before copy.
Reason sits in NaN section below.

Build after edit. Then gate screenshots. Palette tuning waits for gate
evidence. Albedo, groove depth, dust strength stay frozen this diff.

## Spine NaN guard, mandatory design

History: dt 0 division made lean and carve NaN, camera roll inherited
NaN, view matrix went NaN, canvas went black, HUD stayed live.
SNOWFLOW_NOTES.md root cause 1. Worm spine gets guard at its own door.

Rules, with current code audit:
1. Zero division by dt anywhere in worm code. Current update keys on
   dt sign only, simDt clamps 0.0001 to 0.1, clock adds simDt.
   dt 0 or bad dt skips integration, still syncs uniforms. Good.
2. Finite check at entry each frame: controller position x, y, z,
   facing, speed. Current code checks all five before history write.
   Seed falls back to facing 0, position 0 on bad reads. Good.
3. Full finite scan of spine texture before every upload. Current
   _scanFinite walks all 1,536 floats. Bad value triggers reseed,
   rescan, then hide mesh plus warn once on second failure. Good.
   Upload happens on seed and teleport only, scan cost stays tiny.
4. Terrain height fallback: seed checks heightAt result finite,
   falls back to controller y, then 0. Good.
5. Teleport guard: head jump over 400 m reseeds spine at player.
   Keeps parked worm near play area after long travel. Pop risk at
   400 m sits inside fog range, gate will show.
6. WGSL axis guard: wormSafeAxis returns fallback under length 1e-7,
   denominator uses max(l, 1e-8). Zero length axis stays safe.
   NaN axis still passes through, since NaN length fails the under
   test and max with NaN gives NaN. CPU scan rule 3 is the real
   NaN wall. WGSL guard alone proves nothing. Keep both.
7. Denominators in shader: wormCount minus 1 uses max with 1.0.
   Column clamps 0 to 95. Radius scale clamps 0.05 to 2.0.
   spineT clamps 0 to 1. Good, given finite inputs from rule 3.
8. Camera gap: update copies cameraPos with no finite check. Bad
   camera value would poison cameraPos uniform and fragment view
   vector. One line fix in diff above closes it.
9. Zero damped fields in 7a. Damping passes NaN through forever.
   Later undulation phase needs same audit before landing.
10. Spine arrays seed full on frame one, warmUp seeds plus uploads
    plus syncs before whenReady. Zero filled texture never draws.

Future history advance, Step 8 era, keeps same door: validate rider
x, z, facing, travelled distance finite before commit; bad frame keeps
last good spine; bad station triggers reseed; tangent length under
1e-5 falls back to last good right; history keys on travel distance,
clock only adds dt.

## Gate screenshot needed

Player POV in Anthony Chrome, console open. Build success counts zero.
Screenshot decides. Order:
1. Title wait 10 seconds, click start. First frame lit, dunes plus
   character plus worm head ahead right, body trailing. Console zero
   WGSL errors, zero whenReady rejection, zero worm warnings.
   Title wait retests dt 0 guard at original black scene gate.
2. Spawn frame, zero input: tube reads as one body, lip band distinct,
   grooves even spacing across head section, hide separates from dune
   colour, tail tapers into sand. Neck fold from defect table gone:
   rings arc 8 to 13.56 occupy own ground, single layer.
3. Move toward worm side, side view: belly buried, top arc clean,
   seam line closed along flank, tail tip rests on sand.
4. Ride straight 10 seconds past worm, look back: tube holds shape,
   zero smear, zero black frame, HUD live.
5. Cast Surge or Blow near hide: spell light reaches hide with smooth
   falloff, amber stays under hard clipping.
6. Idle 5 seconds: frame stable, zero guard logs in console.

Expected 7a limits, pass anyway: worm casts zero shadow until 7b.
Worm absent from depth prepass until 7c, TAA edge artefacts possible.
Mouth opening faces away from spawn, funnel and teeth read only from
front angle. Judge tube, grooves, lip, colour separation this gate.

Fail rule: black frame, missing worm, folded neck, NaN warning, or
console compile error stops slice. Revert 7a commit, keep prior green
steps, report console text verbatim plus screenshot.

## Risks

- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common. Prepared worm WGSL names checked clean on read:
  wormStation, wormSafeAxis, wormSkinPoint, wormSkinNormal, groovePhase,
  grooveFade, dust, slot. Compile still proves at warmUp only.
- Unused uniforms wormTime and sssStrength declared in fragment,
  wormTime also in vertex. Compiler may strip them. JS list plus
  setters stay harmless. Watch console warnings at gate.
- Ring frames use fixed right and up from facing. Spine sine bend plus
  terrain slope shear rings a little. Side view shot judges kink.
- Centre lift uses radius estimate 2.6 times (1 minus t times 0.75),
  profile radius differs per arc. Tail lift 0.27 m with profile radius
  near 0.02 at tip: tip may float. Head lift 1.09 m, radius 2.55:
  deep burial, top reads strong. Gate shot decides, constants only
  follow-up diff if tip floats.
- Groove band: light ridge narrow, dark phase wide. Hide may read
  darker than albedo suggests. Palette knob is ALBEDO row 0 in
  src/worm/worm.js, constants only, after gate evidence.
- Identity quartet present in geometry builder. Rendering group 1 set
  in worm.js. Culling vanishing risk covered.
- Stock materials: zero in worm module. Custom WGSL only. Good.
- WarmUp: beauty material only, flags false keep depth and prepass
  makers unbuilt. First play frame compiles nothing new. Good.

## Revert point

Record pre-7a green commit hash in 7a commit message before push.
Revert target is that hash. One git revert of 7a commit restores prior
game: edited files gain lines only, new worm files sit unreferenced.
Emergency hide without revert: set worm.mesh.isVisible false after
construction in main, plus skip worm.update line in frame loop.
Sandworm class has no setVisible method yet, mesh flag is the switch.

## Recommendation

Apply three value edits in src/worm/wormGeometry.js plus camera finite
check in src/worm/worm.js, build, then run 7a gate shots after 4b gate
passes. Geometry fix first, palette judgement after screenshots.
