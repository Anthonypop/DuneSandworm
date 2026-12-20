# R8 026 Step 7a worm beauty: wire the prepared worm, guard the spine

Role: employee 26, topic 7a-worm-beauty. Design note only. Zero source edits.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-031 and r7-035 7a notes,
src/worm/wormGeometry.js, src/shaders/lib/worm.wgsl, worm.vertex.wgsl,
worm.fragment.wgsl, src/shaders/registry.js, src/main.js in full,
src/vfx/surfWake.js material, uniforms, warmUp and synthetic spine sections,
src/character/character.js palette and material pattern.

## State found in tree

- Prepared and unwired: src/worm/wormGeometry.js (63 m loft, mouth funnel,
  three tooth rows, aux slot plus ao, wormData spineT, arc, angle, radius),
  src/shaders/lib/worm.wgsl (spine texture skinning), worm.vertex.wgsl,
  worm.fragment.wgsl (ring grooves, dust, wrap diffuse, SH ambient, cascade
  shadow receive, spell lights, aerial fog).
- Missing: registry entries, JS driver, spine texture, material, uniform
  setters, albedo values, warmUp, main.js wiring. Nothing imports the worm
  files today, so the live build carries zero worm cost and zero worm risk.
- Steps 4a, 5, 6 gate passed Dec 20 19:19 to 19:22 HKT. Step 4b gate pending.
  Land 7a only after the 4b speed plus carve shots pass.

## Teach-back: original mechanism this reuses

- surfWake.js: CPU owns the spine, GPU places vertices. Static lattice mesh,
  one RawTexture RGBA float, NEAREST, clamp wrap, textureLoad in shader.
  Hard choices resolve once on CPU. The shader reads numbers and places
  vertices. One shared lib include defines the surface for every pass, so
  beauty, depth and prepass shapes match by construction. That is why 7b
  shadow and 7c prepass stay cheap later: same lib/worm.wgsl skinning.
- _makeMaterial pattern: ShaderMaterial WGSL, explicit attributes list,
  explicit uniforms list ending in SPELL_LIGHT_UNIFORMS spread, samplers
  bound once at construction, backFaceCulling false for open sheets,
  renderingGroupId 1 for opaque scene.
- _pushUniforms pattern: cameraPos, sunDir, sunRadiance, shR via setArray4,
  cascadeMatrices via bindMatrixArray, cascadeSplits, cascadeParams,
  shadowTexel, shadowSoftness 1.5, shadowBias 0.018, fog and ambient values
  from settings S. Copy these setters verbatim for the worm.
- warmUp pattern: lay a synthetic valid spine, upload texture, mesh visible,
  push uniforms, await whenReady(material, name, [mesh, false]) behind the
  loading screen. main.js calls warmUp for terrain, figure, spray, wake,
  spells in order, then renders three warm frames.
- character.js palette pattern: albedo slots live in JS as vec4 arrays
  (rgb plus roughness), uploaded with setArray4, values very dark because
  AgX compresses hard and the low sun beam runs warm. Worm albedo follows
  the same rule. Dynamic slot index into a uniform array is proven in
  char.fragment.wgsl line 170, so worm.fragment.wgsl line 51 is safe.
- main.js order: sky, shadows, depthPass, terrain, character, figure, spray,
  wake, spells with addConsumers listing every spell-lit material, post,
  warm-up block, run loop. Wake update runs after shadow refit and figure
  sync, before scene.render.

## Smallest next diff for 7a

Four files. Beauty pass only. Shadow casting stays in 7b. Prepass stays 7c.

1. src/shaders/registry.js, three imports plus three entries:
   import wormLib from "./lib/worm.wgsl?raw";
   import wormVert from "./worm.vertex.wgsl?raw";
   import wormFrag from "./worm.fragment.wgsl?raw";
   INCLUDES: snowWorm: wormLib. SHADERS: wormVertexShader: wormVert,
   wormPixelShader: wormFrag. Without these the include snowWorm and the
   shader names worm fail compile at warmUp.
2. New src/worm/worm.js, class SandWorm, copied from the SurfWake skeleton:
   - Spine texture: RawTexture.CreateRGBATexture, 96 by 4, RGBA float,
     NEAREST, clamp wrap both axes. Row 0 centre xyz plus arc metres.
     Row 1 right xyz plus radiusScale. Row 2 up xyz plus mouth01.
     Row 3 zeros. Matches lib/worm.wgsl header exactly.
   - Mesh from buildWormMesh(scene), renderingGroupId 1, isVisible true.
   - Material: ShaderMaterial name sandWorm, vertex worm, fragment worm,
     attributes position, normal, uv, aux, wormData; uniforms
     viewProjection, cameraPos, wormCount, wormTime, wormMouth, sunDir,
     sunRadiance, shR, cascadeMatrices, cascadeSplits, cascadeParams,
     shadowTexel, shadowSoftness, shadowBias, wormAlbedo, fogDensity,
     fogHeightFalloff, fogStart, aerialStrength, ambientIntensity,
     sssStrength, plus SPELL_LIGHT_UNIFORMS spread; samplers wormTex,
     skyLUT, cascade0, cascade1, cascade2; WGSL language.
     backFaceCulling false: mouth funnel winding faces inward and teeth are
     single triangles, both need two-sided draw like wake and cloth.
   - Albedo slots, rgb plus roughness, dark per character palette rule:
     slot 0 hide [0.055, 0.038, 0.026, 0.88]
     slot 1 mouth rim [0.090, 0.055, 0.032, 0.80]
     slot 2 throat [0.160, 0.045, 0.030, 0.65]
     slot 3 teeth [0.550, 0.480, 0.360, 0.45]
     Upload once with setArray4 wormAlbedo from Vector4 array.
   - Static breach pose for the beauty gate, built once in constructor.
     Player spawns at origin facing 0, forward plus Z. Head station 0 at
     x -14, z 36. Tail station 95 at x 26, z 58. Per station s = i / 95:
     x = -14 + 40 s, z = 36 + 22 s - 8 sin(pi s),
     y = terrain.heightAt(x, z) - 3.0 + 11.0 sin(pi pow(s, 0.8)).
     Head sits about 5 m over ground with mouth toward the player, arch
     peaks near 8 m over ground, tail dives under the sand. arc = s * 63,
     radiusScale 1.0, mouth01 0.6.
   - Basis per station from the tangent to the next station:
     fwd = normalize(centre[i] - centre[i+1]) so the mouth faces out of
     the body, right = normalize(cross(upWorld, fwd)),
     up = cross(fwd, right). Check against lib: cross(right, up) returns
     fwd, matching wormSkinPoint. Local z head depth in the shader then
     pushes mouth and teeth along fwd, toward the player. Correct.
   - update(dt, cameraPos): clock advance with guarded dt, push uniforms
     copied from SurfWake._pushUniforms with wormCount 96, wormTime clock,
     wormMouth 0.6. Pose stays static in 7a. Motion arrives with riding.
   - warmUp(): upload spine texture, mesh visible, push uniforms,
     await whenReady(material, "worm material", [mesh, false]).
3. src/main.js, five touch points:
   - import SandWorm from "./worm/worm.js".
   - Construct after wake, before spells: const worm = new SandWorm(scene,
     sky, shadows, terrain).
   - Add worm.material to spells.addConsumers list so amber spell light
     hits the hide.
   - await worm.warmUp() after wake.warmUp(), before spells.warmUp().
   - worm.update(dt, rig.camera.position) beside wake.update in the loop.
     Add worm to the SNOWFLOW global for console checks.
4. src/shaders/lib/worm.wgsl: NaN guard patch below. No other shader edits.
   worm.fragment.wgsl and worm.vertex.wgsl stay byte-identical.

## Spine NaN guard design, mandatory

Lesson from SNOWFLOW_NOTES: clamp and damp pass NaN through forever, and one
NaN in a view matrix blacked the whole scene. The prepared lib has holes:
wormSafeAxis tests l < 1e-7, and NaN length fails that test, so NaN axis
divides by max(NaN, 1e-8) and stays NaN. clamp(NaN) in WGSL keeps NaN.
Centre, scale and spineT NaN all reach clip space. Guard on both sides.

CPU side, in worm.js before every texture upload:
- finite(v, fallback) helper: Number.isFinite(v) ? v : fallback. Apply to
  every centre, right, up, arc, scale and mouth value written.
- heightAt result checked finite, fallback 0. Tangent length checked
  finite and over 1e-6, fallback fwd (0, 0, 1). right length checked,
  fallback (1, 0, 0) when fwd runs near vertical. Re-orthogonalise up from
  cross(fwd, right) so the basis can never shear.
- dt guard in update: dt finite ? clamp dt to 0..0.1 : 0. Clock checked
  finite each frame, reset to 0 on failure. Freeze mode dt 0 stays legal
  here because nothing divides by dt.
- wormCount written as the literal 96 from the pose builder, derived from
  the same constant that sizes the texture. One constant, both uses.

WGSL side, in lib/worm.wgsl, defence in depth:
- wormFinite3(v, fallback): select fallback when any component fails
  v == v or abs(v) > 1e6. Apply to centre with fallback vec3f(0, -500, 0),
  parking a broken station deep under terrain, invisible, finite clip.
- wormSafeAxis gains the NaN test: if (!(l > 1e-7)) return fallback.
  One comparison covers zero, tiny and NaN lengths together.
- scale: select(1.0, scale, scale == scale) before the existing clamp.
- spineT: select(0.0, spineT, spineT == spineT) before clamp.
- wormCount: denom from select(96.0, wormCount, wormCount == wormCount),
  then clamp count into 2..96 inside the denom max call.
- Fragment side stays as is for 7a: varyings come from guarded vertices,
  and normalize(cameraPos - world) only breaks if the camera sits exactly
  on the hide, a riding-step concern for Step 8.

## Gate screenshot needed

Anthony Chrome, live link, player POV. Two shots:
1. Load, click, hold still. Pass: worm arch crosses the frame ahead,
   head left with open mouth and tooth rows visible, hide reads dark
   brown-grey against golden sand, ring grooves visible on the near flank,
   character and title hint intact, zero black scene.
2. Hold W for three seconds toward the worm. Pass: trench and wake still
   draw, worm grows in frame with stable silhouette, no TAA smear trail
   hiding the mouth, no console errors.
Console check in the same session: SNOWFLOW.worm.mesh.isVisible true,
wormCount uniform 96. Build success alone never passes this gate.

## Risks

- No cast shadow until 7b: the arch may read floaty over bright sand.
  Accept for one slice, judge hide and mouth only, shadow lands next.
- No prepass until 7c: TAA reprojection uses terrain depth behind the
  worm, so edges may ghost while carving past. Shot 2 checks severity.
- Mouth interior depends on backFaceCulling false plus ao darkening.
  If the throat reads flat bright, lower slot 2 albedo before touching
  shader maths.
- Teeth are single triangles at 28 radial segments. Silhouette may read
  sparse at gate distance. Judge from the shot, geometry edit is its own
  later slice.
- sssStrength and wormTime sit declared and unused in the fragment stage.
  Babylon tolerates setters for optimised-out uniforms, proven by wake
  pushing glint values the same way. Zero action.
- Static pose crosses the play field at spawn. Riding and pathing replace
  the pose later. Keep the pose builder isolated in one method so Step 8
  swaps it without touching material or guard code.

## Revert point

Last green: Steps 4a, 5, 6 gate passed, Step 6 commit 5040c4a, plus the
4b scarf commit once its gate passes. 7a lands as one commit touching
registry.js, src/worm/worm.js, src/main.js, lib/worm.wgsl. On any gate
failure revert that single commit. Prepared geometry and beauty shaders
stay in tree, unwired, exactly as they sit today.

Top recommendation: wire the prepared worm as a static guarded breach pose
in one commit, CPU plus WGSL NaN guards included, and gate on the two
player POV shots before any shadow, prepass or motion work.
