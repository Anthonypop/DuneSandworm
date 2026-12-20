# R5B-22 Cross-check: objectives note r5-21, spice shader readiness

Scope: read-only cross-check of `r5-21-objectives.md` against the current
tree (`src/game/objectives.js`, `src/game/props.js`, `src/main.js`,
`src/shaders/registry.js`, installed Babylon `shaderMaterial.pure.js`) and
the pristine reference at `~/workspace/snowflow-reference`. Only this note
was written. No code edited.

## Verdict

Sound, and the smallest plan in r5-21 section "Step 9" is ready to apply
with three amendments listed below. The diagnosis, the material counts,
the shader pair, the factory swap and the six per-frame write renames all
check out against the code as it stands. Nothing in the plan needs logic,
geometry or tuning changes, as claimed.

The amendments matter because two of them decide whether the warm-up
actually rasterises anything, and one decides whether bursts still show
after warm-up. None of them grows the plan past its four files.

## Verified against the tree

- File shape: `objectives.js` is 702 lines, `_glowMaterial` sits at line
  279, constructor builds meshes then scatters records at lines 152 to
  153, objectives constructed at `main.js:216` after the post chain, no
  `warmUp` method exists, and main never awaits any of its materials.
  All as r5-21 states.
- Counts: 5 blooms times 4 materials plus 4 bursts times 3 materials is
  32 StandardMaterials. Meshes are 20 marker meshes plus 4 bursts of
  ring, flash and 8 shards, which is 60. Groups are 1 for cores and
  shards, 2 for halos, beacons, rings, burst ring and flash.
- Logic constants: 5 blooms, collect radius 7 m, goal 12, limit 120 s,
  beacon height 42 m, first distances 45, 72, 100, 128, 156 m, core
  pulse base 1.15 and crest 2.6. The nearest bloom multiplies crest by
  1.35, so peak emissive red reaches about 3.51 in play. The r5-21 claim
  that colour above 1.0 must pass through to the HDR target holds with
  headroom to spare.
- Variant stability: every `_glowMaterial` call site builds at alpha 1
  (core, shard), alpha 0.16 to 0.4 (halo, beacon, ring) or alpha 0
  (burst ring, burst flash). The `alpha < 1` split at build time is
  therefore stable for the life of each material, and no animated alpha
  ever crosses 1. Animated maxima stay at or under 0.85 (burst ring).
- Six write sites: core emissive at line 633, halo alpha and emissive at
  643 to 645, beacon alpha and emissive at 659 to 662, ring alpha at
  678, burst ring alpha at 554, burst flash alpha at 560. The rename
  table in r5-21 covers all of them. Ring, burst ring and burst flash
  never rewrite RGB after construction, so `glow.w` only is exact.
- Colour equivalence: scene fog mode is never set anywhere in `src/`, so
  the stock material applies no fog today and the fog-free shader changes
  nothing. Objectives meshes carry no vertex colours, are not registered
  with the depth prepass or the shadow cascades, and receive no shadows.
  Emissive RGB plus material alpha under `ALPHA_COMBINE` is the same
  output as `glowColor` under `ALPHA_COMBINE`, not premultiplied either
  way. Back face culling default true matches the tuned look.
- Babylon mechanics, read in the installed package: `bindOnlyWorldMatrix`
  supplies `worldViewProjection` when the name appears in the uniforms
  list, `setVector4` stores the reference and `bind` reads it fresh each
  frame, `needAlphaBlending()` returns `alpha < 1.0` or the option flag,
  and `disableDepthWrite` is the base Material property. The proposed
  factory and the in-place `Vector4` mutation work as written. Import
  paths match the ones spray and crystals already use.
- Shader text: the proposed pair follows the house WGSL shape
  (`attribute position`, `uniform` declarations, `vertexInputs` and
  `vertexOutputs`). A fragment-only uniform and no varyings is legal in
  this setup. Declaring only `position` is fine on MeshBuilder geometry,
  which also carries normal and uv attributes the shader ignores.
- Pristine counts: 16 `new ShaderMaterial` constructions, zero
  StandardMaterial, zero PBRMaterial, zero stock lights. Ambient black
  at reference `main.js:97`, carried to Sandworm `main.js:137`. Spray
  factory at `particles.js:117`, crystal factory at `crystals.js:98`.
  Registry diff against pristine is exactly the four worm entries.
  `whenReady` polls per frame and rejects after 25 seconds. The 156 ms
  figure is the crystal comment verbatim.
- Black-scene symptom fit: HUD, compass and debug panel all update
  before `scene.render()` at `main.js:396`, so a throw inside render
  leaves live DOM over a dead canvas. The only StandardMaterial users in
  `src/` are objectives and `props.js:80`. The hedged verdict in r5-21
  (prime suspect jointly with props, unproven alone) is the right
  strength of claim. This cross-check adds no new evidence either way.

## Amendments before applying

1. Warm-up markers are near-degenerate as planned. `_scatter` sets
   `spawnT` to 0, -0.14, -0.28, -0.42, -0.56, so a constructor-end
   `_animateMarkers(0, 0)` writes correct positions but spawn scale
   0.001 and alpha 0 on every marker. The three warm-up frames would
   encode draws of sub-pixel triangles. Pipeline objects still bind on
   draw, but r5-21's own rule 3 asks for a real triangle through the
   pipeline, and this does not clearly deliver one. Fix inside
   `warmUp`: set each `spawnT` to 1, animate once, and restore the
   staggered `spawnT` values in `finishWarmUp` before the loop starts.
   No update runs during warm-up, so the restore is invisible and the
   spawn-in stagger survives.
2. Burst warm-up needs explicit state, not just enabling. Slot 0 ring
   and flash build at alpha 0 and default position and scale. Enabling
   them at the first marker binds the blended pipeline, but at alpha 0
   nothing rasterises visibly and the shared-state argument stays an
   argument. Set `glow.w` to a real value such as 0.5 for the warm-up
   frames, then restore 0 in `finishWarmUp`. Shards need no enabling:
   the opaque pipeline is already covered by the cores. `finishWarmUp`
   must hide the slot with `setEnabled(false)`, matching `_hideBurst`.
   Hiding with `isVisible = false` would survive `_fireBurst`, which
   only calls `setEnabled(true)`, and the first collected burst would
   stay invisible forever. The same care applies to `setVisible(on)`:
   flip `isVisible` on marker and burst meshes, never touch enabled
   state, so a hidden burst pool stays hidden when toggled back on.
3. Main changes are four, not two added lines. The plan needs the
   `warmUp` await in the warm-up block, `finishWarmUp()` beside
   `spells.finishWarmUp()`, the props toggle calling
   `objectives.setVisible(on)` in place of the name-prefix loop, and a
   safe mode re-hide after the warm-up frames, since `warmUp` forces
   visibility that safe mode had turned off before warm-up. Order in
   main: warm-up frames, then `finishWarmUp()`, then re-hide if SAFE.
   Still small, but whoever applies it should budget for all four edits
   and test the safe toggle in both directions.

## Small corrections to r5-21

- Safe mode hiding: the spice and bloom name loop is at `main.js:239`,
  and the SAFE `setToggle` calls are at lines 245 to 248. The note cites
  244 to 245 for the loop. Five lines of drift, no substance change.
- Pristine system list: the 16 constructions sit in character (4),
  terrain (3), crystals (3), wake (3), sky (1), water (1) and spray (1).
  Shadows constructs none. The note lists shadows and omits nothing
  else.
- Wake does use a stand-in: `_syntheticSpine()` plus forced visibility
  in its `warmUp`. Only spray warms up with no stand-in, because its
  mesh always draws. The contract summary is otherwise accurate.
- Acceptance wording: normal boot will not show the full five bloom
  chain at first presented frame. Positions land at 45 to 156 m, but
  spawn-in grows each bloom over roughly half a second with stagger.
  Judge the chain after one second, and judge the first frame only for
  absence of the origin stack.
- `warmUp` needs a `whenReady` import from `../core/gpuUtil.js` and a
  headless no-op when scene is null or materials are null after a mesh
  build failure. The note states the no-op requirement in its acceptance
  checks; the import is the only unlisted line in objectives itself.
- Props reuse note holds: props materials are flat colours, but props
  meshes carry baked vertex colour tints with `hasVertexAlpha` on some
  kinds, so the spice pair serves props only after one extra attribute
  and varying, exactly as r5-21 says. Employee 22 scope stays separate.

## Readiness checklist

1. Diagnosis verified: yes. Stock material family, missing warm-up and
   origin stack all confirmed in code.
2. Replacement verified: yes. Shader pair, factory, variant split and
   write renames are exact against current call sites.
3. Warm-up contract verified: yes, with amendment 1 so markers rasterise
   at real scale and amendment 2 so the burst slot rasterises at real
   alpha and retires through `setEnabled`.
4. Main wiring verified: yes, with amendment 3 counting all four edits
   and fixing their order.
5. Acceptance checks usable: yes, with the one second spawn-in allowance
   above. Add one check: toggle props off and on in safe mode, then
   collect a bloom and confirm the burst ring and flash appear. That
   single sequence covers amendments 2 and 3.
6. Open question unchanged: whether objectives or props, or neither,
   blacks the scene on the failing machine still needs the safe mode
   frame and the debug panel last error line from that machine. This
   plan removes the contract violation regardless of that answer.
