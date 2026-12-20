# R8-028 Step 7a worm beauty

Employee 28, topic 7a-worm-beauty. Note only. Zero source edits.
Gate state: Steps 4a, 5, 6 passed Dec 20 19:19 to 19:22 HKT.
Step 4b scarf gate pending. Worm files already sit in the tree:
src/worm/worm.js, src/worm/wormGeometry.js, src/shaders/lib/worm.wgsl,
src/shaders/worm.vertex.wgsl, src/shaders/worm.fragment.wgsl, plus
registry and main wiring. Shadow flag WORM_SHADOW stays false for 7b.
Prepass flag WORM_PREPASS stays false for 7c.

## Teach-back: original mechanism

Original wake, src/vfx/surfWake.js plus src/shaders/lib/wake.wgsl:
CPU writes a spine into a small float RawTexture, one column per
station, rows for position and per station scalars. A static lattice
mesh carries only a station parameter. The vertex shader loads spine
columns with textureLoad, rebuilds world position per vertex, and the
shared lib function keeps beauty, depth, and prepass shapes equal.
Mesh uses alwaysSelectAsActiveMesh, freezeWorldMatrix,
doNotSyncBoundingInfo, renderingGroupId 1, backFaceCulling false.
warmUp seeds a real spine, forces the mesh visible, pushes uniforms,
then awaits whenReady behind the loading screen. Spell lights reach
the surface through SPELL_LIGHT_UNIFORMS plus addConsumers in main.

Original character, src/character/character.js plus char.fragment.wgsl:
geometry carries a material slot in aux.x and baked occlusion in
aux.y. Fragment reads slot albedo and roughness from a vec4 array,
then wrapDiffuse sun, shadow lookup, SH irradiance, spell lighting,
and applyAerial. Every original smoothstep call uses rising edges,
with a leading 1.0 minus term for falling fades.

Current worm copies both patterns. Spine texture is 96 by 4: row 0
centre xyz plus arc, row 1 right xyz plus radius scale, row 2 up xyz
plus mouth value, row 3 zeros. Geometry is a 63 m loft, 180 length
rows, 28 radial segments, radius profile 2.55 m at the mouth rim
tapering to 0.02 m at the tail, plus a mouth funnel and three tooth
rows. Slots: 0 hide, 1 lip, 2 mouth, 3 teeth. Seed places the head
20 m ahead and 7 m to the side of spawn, body trailing with a sine
bend, centre height terrain plus 0.42 times radius, so the belly
sits buried and the back breaches the sand.

## Defect found by rereading, fix before the gate shot

lib/worm.wgsl line 34 adds local z along fwd for every vertex with
spineT at or below 0.12, through step(spineT, 0.12). Body vertices
encode z as minus arc. The spine centre already sits arc metres
behind the head, so the extra term counts that distance twice.
Arc 3 m lands 6 m behind the head. Arc 6 m to 7.56 m lands a clamped
6 m extra back. Arc past 7.56 m gets zero extra. Result: stretched
head, then a hard kink near arc 7.56 m. Mouth funnel and teeth get
the same double count at a smaller scale, since their spineT encodes
0.4 times depth plus the full z term on top.

Second defect: worm.fragment.wgsl line 57 calls
smoothstep(0.42, 0.18, groovePhase) with falling edges. WGSL leaves
that case undefined. Original code always writes the rising form
with a 1.0 minus term. Ring grooves may vanish or band per driver.

## Exact smallest next diff

Four small edits, zero new uniforms, zero logic change elsewhere.

1. src/shaders/lib/worm.wgsl: add a mat parameter and gate local z
   by slot. Mouth slot 2 and teeth slot 3 keep their depth. Hide
   slot 0 and lip slot 1 get zero.

   fn wormSkinPoint(wormTex: texture_2d<f32>, wormCount: f32,
       spineT: f32, localPos: vec3f, mat: f32) -> vec3f {
       ...
       let zLocal = clamp(localPos.z, -6.0, 0.5);
       let zGate = step(1.5, mat);
       return centre + right * localPos.x * scale
           + up * localPos.y * scale + fwd * zLocal * zGate;
   }

2. src/shaders/worm.vertex.wgsl: pass the slot through.

   let world = wormSkinPoint(wormTex, uniforms.wormCount,
       vertexInputs.wormData.x, vertexInputs.position,
       vertexInputs.aux.x);

3. src/worm/wormGeometry.js: mouth and teeth spine arc becomes 0,
   so their centre is the head station and local z alone sets depth.
   Mouth row push: replace Math.max(0, -z * 0.4) with 0.
   Tooth base push: replace arc 0.3 with 0.
   Tooth tip push: replace arc 0.5 with 0.
   Groove shading reads arc only for slot 0, so slots 2 and 3 keep
   their look.

4. src/shaders/worm.fragment.wgsl line 57, rising edges only:

   let groove = smoothstep(0.0, 0.16, groovePhase)
       * (1.0 - smoothstep(0.18, 0.42, groovePhase));

Forward warning for 7b and 7c: depth and prepass vertex shaders
must pass aux.x the same way, and their attribute lists in
src/worm/worm.js must gain "aux". Copying the old call shape there
would rebuild the kink inside the shadow and prepass shapes.

## Spine NaN guard design, mandatory, already mostly in tree

Keep every layer. CPU scan is the real guard, WGSL guards cover
degenerate axes only, since clamp and length pass NaN through.

1. dt guard: update returns through sync when dt is non-finite or
   at or below 0. Integration dt clamps to 0.0001 to 0.1. This
   mirrors the black scene fix, commit 4ebf2bc.
2. Input guard: controller position, facing, and speed must all
   pass Number.isFinite before any spine write. Seed falls back to
   facing 0 and position 0 on bad reads.
3. Terrain guard: heightAt result gets a finite check per station,
   fallback is controller y, then 0.
4. Upload guard: _scanFinite walks all 1536 floats before
   dataTex.update. One bad value triggers one reseed and a rescan.
   A second bad scan hides the mesh, warns once, and skips upload.
   A poisoned texture never reaches the GPU.
5. Teleport guard: head to player distance past 400 m reseeds.
6. WGSL guards: column index clamps 0 to 95, spineT clamps 0 to 1,
   radius scale clamps 0.05 to 2.0, wormSafeAxis swaps in unit
   fallbacks for near zero right, up, fwd, and normal vectors.
7. Warm-up guard: seedSpine plus _upload plus sync run before
   whenReady, so the first compile binds a finite spine.

One gap worth a later tiny diff: sync copies cameraPos with no
finite check. A NaN camera already blacks the whole frame through
the view matrix, so the worm adds no new failure mode there.

## Gate screenshot needed

Player POV in Anthony Chrome, console open, after the 4b gate:

1. Spawn frame, no input: head ahead right, mouth rim and teeth
   visible, body trailing into sand, character and dunes lit,
   console clean, zero worm reseed warning.
2. Side view of head and neck: smooth join through arc 6 m to 9 m,
   zero kink, zero stretched segment behind the lip. This shot
   proves the zGate fix.
3. Front three-quarter mouth view: teeth inside the rim, funnel
   darkening toward the throat, lip slot distinct from hide.
4. Flank close view: ring grooves read at 1.35 m pitch, dusting on
   the back, belly darker, hide separates from dune colour.
5. Idle 5 seconds plus a short ride past the body: frame stable,
   worm parked, zero smear, zero black frame. Cast one ability
   near the body and check spell light lands on the hide.
6. Missing cast shadow passes 7a. Shadow belongs to 7b.

## Risks

- Albedo values sit dark: hide 0.055, 0.038, 0.026 with roughness
  0.86. Sun 4.2 and exposure 0.105 stay frozen, so tune slot values
  only after the gate shot, one constants diff.
- Head sits 20 m ahead at spawn. Camera arm and dune crests may
  hide the mouth in the spawn frame. Move the seed offset only
  after seeing that frame.
- backFaceCulling false plus normal flip in fragment keeps the
  funnel lit from inside. Teeth are single triangles, so tooth
  backs read through the flip. Gate shot 3 decides.
- Parked spine means zero undulation in 7a. Beauty only. Motion
  waits for riding in Step 8.
- New identifiers zGate and mat clear the reserved word list.

## Revert point

Record the pre-7a green commit hash in the 7a commit message once
the 4b gate passes. One git revert of the 7a commit restores the
prior game: worm files stay in tree unreferenced, registry and main
lines leave with the revert. Fast hide with zero revert:
SNOWFLOW.worm.mesh.isVisible = false in console, since _upload only
runs on seed and teleport.
