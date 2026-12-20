# R8-038 Step 7b worm shadow: audit of the pushed slice

Employee 38, topic 7b-worm-shadow. Note only. Zero source edits.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r7-041 to r7-050 7b notes,
src/render/shadows.js in full, src/shaders/lib/shadowLookup.wgsl,
charDepth, clothDepth, crystalDepth, wakeDepth, terrainDepth vertex
shaders, terrainDepth fragment, src/worm/worm.js, wormGeometry.js,
lib/worm.wgsl, worm.vertex.wgsl, wormDepth.vertex.wgsl, registry.js,
main.js boot and loop order, character, crystal, wake, terrain caster
lines.

State today: 7b already sits in the tree and PROGRESS.md records commit
4a49a5f pushed, gate pending. WORM_SHADOW is true. wormDepth.vertex.wgsl
exists. registry.js holds wormDepthVertexShader. This note audits that
slice against the original and names the smallest next diff.

## Teach-back: original mechanism

- shadows.js is hand rolled. Terrain, character, wake, and crystals place
  vertices inside vertex shaders from data textures. A generic depth pass
  would rasterise the flat lattice and shadow against a surface absent
  from the beauty frame. Each caster reruns its own surface function in
  the depth pass. Only the projection matrix changes. charDepth reruns
  skinPoint, clothDepth reruns sampleCloth, crystalDepth reruns
  crystalPoint, wakeDepth reruns wakePoint, terrainDepth reruns the
  clipmap placement plus deform. The worm obeys the same rule through
  wormSkinPoint in lib/worm.wgsl, shared by beauty and depth.
- CASCADE_COUNT is 3. RESOLUTION is 2048. SPLITS are [26, 95, 330]
  metres. Each cascade is an R32F render target cleared to 1.0, so
  unwritten texels occlude nothing. Depth lives in a plain colour target
  so PCSS can run a real blocker search in shadowLookup.wgsl.
- registerCaster(mesh, makeMaterial, cascades) is the whole contract. It
  clamps the count to 3, calls makeMaterial(i) once per cascade from the
  near end, pushes the mesh into that cascade renderList, and binds the
  per-cascade material through setMaterialForRendering. One material
  instance per cascade holds that cascade matrix. _fitCascade pushes
  lightViewProjection into every registered material each frame.
- Cascade choice on the receiver side keys off view distance in
  sunShadow. Under 26 m reads cascade 0, 26 to 95 m reads cascade 1,
  95 to 330 m reads cascade 2. Each slice cross-fades into the next over
  its last 12 percent, so the 83.6 to 95 m band mixes cascade 1 and
  cascade 2 results. A caster missing from cascade 2 fades to half
  strength across that band and vanishes past 95 m.
- Small casters stop at 2 cascades. CHAR_CASCADES, CRYSTAL_CASCADES, and
  WAKE_CASCADES are all 2. The stated reason in shadows.js is size: a
  two metre figure spans about two texels in cascade 2 and its shadow
  reads as a grey smudge. Terrain casts into all 3.
- The light volume depth solve uses setHeightBounds. Terrain build calls
  it with minHeight minus 4 and maxHeight plus 6, and _fitCascade adds
  MARGIN 12. The parked worm top sits near terrain height plus 3.7 m
  (centre at height plus radius times 0.42, radius 2.75 m at the mouth
  swell, top near centre plus 2.75). That fits inside the plus 6 bound
  with room to spare. Height bounds need zero change for 7b. Breach
  height in a later step reopens this check.
- Warm-up rule: every depth material compiles behind the loading screen
  through whenReady. Character warmUp loops its depth materials. The
  worm warmUp does the same. main.js awaits worm.warmUp before the run
  loop, after shadows.update has fitted the cascades once.

## Audit of the pushed 7b slice

Correct against the original pattern:

- wormDepth.vertex.wgsl includes snowWorm and calls the identical
  wormSkinPoint with wormData.x and position, then projects by
  lightViewProjection. Beauty and depth surfaces match by construction.
- Fragment reuses terrainDepth, writing input.position.z into R32F. The
  hide is opaque with zero discard, so the wake erosion fragment has no
  counterpart here. Correct choice.
- _makeDepthMaterial declares attributes position, normal, wormData,
  uniforms lightViewProjection, wormCount, wormTime, sampler wormTex.
  sync() pushes wormCount and wormTime into every depth material each
  frame. shadows.js pushes lightViewProjection per cascade.
- backFaceCulling false matches the beauty material, so the mouth funnel
  interior casts with the same faces the camera sees.
- mesh.alwaysSelectAsActiveMesh is true and the world matrix is frozen,
  matching character, wake, and crystal meshes whose CPU bounds lie.
- Receiver side needs zero work. Terrain already samples all three
  cascades. The worm beauty material carries cascadeMatrices,
  cascadeSplits, cascadeParams, shadowTexel, shadowSoftness 1.5,
  shadowBias 0.018, matching the wake values.

One value disagrees with the r7 verdicts: WORM_CASCADES is 2 in
src/worm/worm.js line 15. r7-041 and r7-042 both settled on 3 before the
slice shipped. The size maths still holds. The body is 63 m long with
max radius 2.75 m, diameter 5.5 m. In cascade 2 a texel covers roughly
32 cm, so the body spans about 17 texels across and its shadow stays
legible through the whole 95 to 330 m slice. At 2 cascades the shadow
fades across the 83.6 to 95 m cross-fade band and disappears past 95 m
while the body still fills the frame. Riding and breach steps make that
pop a certainty during approach. Cost of the third cascade is one extra
draw of about 10.4k triangles with spine texture fetches, beside a
terrain clipmap already drawing into all three cascades.

## Smallest next diff

One line in src/worm/worm.js:

```diff
-const WORM_CASCADES = 2;
+const WORM_CASCADES = 3;
```

Zero other files. registerCaster already loops to the count, warmUp
already loops _depthMats, sync already loops _depthMats. The third depth
material appears, compiles behind the loading screen, and receives its
matrix from _fitCascade with zero new wiring. Land it before the 7b gate
shot so the gate tests the final form.

## Spine NaN guard: current state and the WGSL hole

CPU guard in worm.js is sound and stays the primary gate:

- update() skips integration on non-finite or non-positive dt and still
  syncs uniforms. simDt clamps to [0.0001, 0.1].
- Controller reads get finite checks before any spine write. seedSpine
  falls back to facing (0, 1) and position (0, 0) on bad reads, and a
  non-finite terrain height falls back to controller height, then 0.
- _upload scans all 1536 spine floats with Number.isFinite before
  dataTex.update. A bad scan reseeds once, scans again, then hides the
  mesh and warns once. A bad spine never reaches the GPU texture.
- Teleport guard reseeds past 400 m of head drift.

The WGSL side has a hole. wormSafeAxis in lib/worm.wgsl reads:

```wgsl
let l = length(v);
if (l < 1e-7) { return fallback; }
return v / max(l, 1e-8);
```

A NaN axis gives l equal to NaN. The comparison l < 1e-7 is false for
NaN, so the fallback never fires and the division returns NaN. The same
gap covers centre: a NaN station centre mixes straight into the world
position, and clamp on a NaN scale or spineT has undefined results in
WGSL. Today the CPU scan keeps NaN out of the texture, so the hole is
latent. Step 8 riding writes the spine every frame from live motion,
which raises the stakes. Defence in depth belongs in the shared include
so beauty, depth, and prepass all inherit it.

Exact guard design, separate micro-diff after the cascade flip, one file
src/shaders/lib/worm.wgsl:

```wgsl
fn wormFinite3(v: vec3f) -> bool {
    return all(v == v) && all(abs(v) < vec3f(1e30));
}
fn wormSafeAxis(v: vec3f, fallback: vec3f) -> vec3f {
    let l = length(v);
    if (!(l >= 1e-7) || !(l < 1e30)) { return fallback; }
    return v / l;
}
```

The negated comparisons catch NaN, since every ordered comparison with
NaN is false. In wormSkinPoint, add three selects before use:

```wgsl
let safeT = select(0.0, spineT, spineT == spineT);
let rawScale = mix(s0[1].w, s1[1].w, t);
let scale = clamp(select(1.0, rawScale, rawScale == rawScale), 0.05, 2.0);
let rawCentre = mix(s0[0].xyz, s1[0].xyz, t);
let centre = select(vec3f(0.0, -1000.0, 0.0), rawCentre, wormFinite3(rawCentre));
```

Parking a bad station at y minus 1000 puts it outside the light volume
and under the terrain, so a corrupt station writes zero depth and zero
beauty pixels. The rest of the body keeps rendering. Reserved-word
check: wormFinite3, safeT, rawScale, rawCentre collide with zero banned
identifiers. Uniform lists stay untouched, since the guard reads only
existing inputs.

## Gate screenshots needed

Player POV in Anthony Chrome on the live link, after the cascade flip:

1. Spawn view facing the parked worm. Long shadow on the sand beside the
   body, edge softness matching the character shadow, zero acne stripes
   on the hide, zero peter-panning gap at the belly contact line.
2. Ride or walk away until the worm sits past 95 m view distance, then
   look back. Shadow still present under the body. This shot proves
   cascade 2 and fails on the current value 2.
3. Slow approach through the 83.6 to 95 m band. Shadow strength holds
   steady with zero visible fade step.
4. Mouth close view. Teeth and funnel shadow inside the mouth rim, no
   light leak through the head onto the sand behind it.
5. Title to first click frame. Zero black scene, boot bar completes,
   proving the third depth material compiled in warmUp.

## Risks

- Cascade 2 texel size near 32 cm gives a coarse shadow edge at range.
  PCSS softness 1.5 on the terrain receiver already handles terrain
  self-shadow at that scale, so the worm edge should match its ground.
- Self-shadow acne on the curved hide at grazing sun, elevation 13
  degrees. shadowBias 0.018 matches the wake. If acne appears, raise the
  worm receiver bias toward the terrain value 0.022 in one numeric step.
  Keep the depth side untouched.
- One extra 10.4k triangle draw per frame. Vertex bound, small beside
  terrain and post. Watch the overlay GPU row in the gate session.
- The WGSL guard micro-diff touches the shared include, so beauty, depth,
  and prepass all recompile. It ships as its own commit with its own
  gate, after the cascade flip passes.

## Revert point

Cascade flip reverts by restoring WORM_CASCADES = 2, one line, zero
other files. Full 7b revert sets WORM_SHADOW = false in src/worm/worm.js:
registerCaster stops running, zero depth materials get created, the
wormDepth shader and registry entry sit dormant, beauty keeps rendering
with zero cast shadow. Last green before 7b is the Step 7a commit
62bbbad recorded in PROGRESS.md.

Top recommendation: flip WORM_CASCADES from 2 to 3 in src/worm/worm.js
before the 7b gate shot, then land the worm.wgsl NaN guard as its own
micro-diff.
