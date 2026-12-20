# r6 orig-07: Step 9 spice objective loop and HUD

Scope: proposal only. No source files edited. Sources read: SNOWFLOW_NOTES.md,
PROGRESS.md, docs/company/r5-18-hud.md, r5x-e04-spice-loop.md,
r5x-e05-timer-score.md, clean src/main.js, src/core/input.js,
src/core/gpuUtil.js, src/shaders/registry.js, src/spells/crystals.js,
and the same files in snowflow-reference.

## Teach-back: relevant original code

1. The original game has zero objective code. No spice, no timer, no HUD
   score, no started flag. Grep of the clean tree finds spice only in the
   index.html tagline. Step 9 adds a new system. It copies patterns from
   old systems and changes zero old behaviour.
2. Boot order in src/main.js: registerShaders() at line 84, scene build,
   warm-up block lines 169 to 201, run loop line 207, loading.done() at
   line 285. The loop starts before loading.done(). The world is live
   behind the boot screen.
3. Click does one job in the original: input.js lines 46 to 48 request
   pointer lock. input.locked flips on pointerlockchange, lines 50 to 58.
   Nothing else reads the click. SNOWFLOW_NOTES root cause 4 names the
   fix: an explicit started flag, with the timer gated on it.
4. Frame dt in main.js lines 209 to 213: dtMs clamped to 100, dt equals
   dtMs over 1000, freezeTime forces dt 0. Every system gets the same dt.
   controller.js lines 142 to 143 divide by step h. SNOWFLOW_NOTES root
   cause 1: feeding dt 0 into that divide made NaN lean, NaN camera roll,
   black canvas, live DOM HUD. The old title gate did exactly that.
5. Every material is custom WGSL. main.js line 101: no stock lights,
   scene.ambientColor is black. crystals.js lines 98 to 125 show the
   template: ShaderMaterial with shaderLanguage WGSL, an explicit
   uniforms list, samplers list, alphaMode and depth flags set by hand.
6. Shader sources register in src/shaders/registry.js. SHADERS map keys
   follow the pattern nameVertexShader and namePixelShader. A material
   built with vertex name spice reads spiceVertexShader.
7. Warm-up is a hard gate. gpuUtil.js whenReady polls isReady and rejects
   after 25 seconds, and its error text names WGSL compile error as the
   usual cause. main.js lines 173 to 190 await warmUp for terrain,
   figure, spray, wake, spells, sky, depth pass and post passes. Lines
   195 to 198 render three real frames so pipelines bind once. A material
   missing from this block first compiles inside a live frame.
8. Rendering groups: main.js lines 99 to 100 stop depth clears between
   groups. Group 1 holds opaque terrain and figure. Group 2 holds alpha
   blended water and spray, depth tested against group 1. Spice markers
   belong in group 2.
9. HUD pattern from r5-18-hud.md: fixed DOM root, z-index 40,
   pointer-events none, pure paint. The hint layer in index.html uses
   the same pattern at z-index 50. DOM HUD stays visible over a dead
   canvas, so HUD alone proves nothing. Screenshot decides.
10. Terrain height comes from terrain.heightAt(x, z), terrain.js line
    375. Marker ground height and respawn placement read it on CPU.
11. Loop numbers from r5x-e04-spice-loop.md, proven in the old tree:
    5 active blooms, goal 12, clock 120 seconds, collect radius 7 m
    horizontal, hover 2.4 m, beacon column 42 m, first distances 45,
    72, 100, 128, 156 m, respawn band 95 to 175 m ahead inside a cone
    of half angle 0.55 rad, recycle past 280 m. Score, chain and pity
    rules from e04 and e05 wait for a later step. Step 9 ships the loop.

## Proposed small diff

New files, two only:

- src/game/spice.js: SpiceLoop class. Owns 5 marker meshes, one shared
  ShaderMaterial, HUD DOM root, timer, collect test, respawn, restart.
  Public fields: started, spice, timeLeft, state. Methods: warmUp(),
  update(dt, character), restart().
- src/shaders/spice.vertex.wgsl and src/shaders/spice.fragment.wgsl:
  vertex passes world position and a height fade value. Fragment mixes
  a deep orange core colour with a bright rim by view angle and pulses
  with uniform timeSec. Uniforms, exact list both sides: viewProjection,
  world, cameraPos, timeSec, tintGain. Attributes: position, normal.
  Identifiers use safe names: ringMask, glowMix, heightFade.

Edits to old files, four small hunks:

1. src/shaders/registry.js, import block near line 58 and SHADERS map
   near line 121.
   Old: crystal imports and crystalVertexShader entries stand alone.
   New: add spiceVert and spiceFrag imports, plus spiceVertexShader and
   spicePixelShader entries beside the crystal entries.
2. src/main.js, import block near line 35.
   Old: `import { whenReady } from "./core/gpuUtil.js";`
   New: same line, plus `import { SpiceLoop } from "./game/spice.js";`
3. src/main.js, after spells build near line 165, before rig.groundAt.
   Old: `rig.groundAt = (x, z) => terrain.heightAt(x, z);`
   New: `const spice = new SpiceLoop(scene, terrain, character);` then
   the rig.groundAt line unchanged. Constructor places the first five
   markers ahead of spawn and builds the HUD root. Timer reads 2:00.
   Spice reads 0 / 12.
4. src/main.js, warm-up block after line 183, and run loop near line 255.
   Old: `await spells.warmUp(...)` then sky whenReady at line 184.
   New: insert `await spice.warmUp();` between them. Markers stay
   visible through the three warm frames at lines 195 to 198.
   Old loop tail: `spray.update(dt, rig.camera.position);`
   New: same line, plus `spice.update(dt, character);` after it.

Started flag and timer rules, inside spice.js:

- Constructor adds one canvas click listener. First click sets
  started true and records start time. The same click still requests
  pointer lock through input.js. Zero change to input.js.
- update(dt, character) always pulses markers with accumulated visual
  time. Timer and collect test run only while started is true and
  state is playing. Before the click the HUD holds 2:00 and 0 / 12 for
  as long as the player waits.
- Timer step equals Math.min(dt, 0.1). Collect test runs before the
  timer tick, so a twelfth collect on the final frame wins.
- dt reaching character, figure, rig and every old system stays the
  real frame dt at all times. The started flag gates spice state only.
  No code path writes dt 0 for a title or waiting state.
- Win at 12 spice: state won, timer holds, HUD message shows final
  time and press R. Clock zero: state timeup, message shows count and
  press R. R key restarts with started still true and a fresh scatter
  ahead of current heading.
- HUD root: position fixed, inset 0, z-index 40, pointer-events none.
  Spice count top left, timer top centre, message centre. Text updates
  only when the shown second or count changes.

Marker build rules, inside spice.js:

- One ShaderMaterial named spice, shaderLanguage WGSL, following
  crystals.js lines 98 to 125. backFaceCulling false, alphaMode
  ALPHA_COMBINE, needAlphaBlending true, disableDepthWrite true so the
  beacon glows over dunes and depth test still hides it behind a crest.
- Five meshes share the one material. Each mesh holds an octahedron
  core plus a tall thin beacon quad, built once with VertexData.
  Respawn moves mesh position only. Pulse scales the core through
  mesh scaling on CPU. Zero per-frame allocation.
- renderingGroupId 2 on every marker mesh.
- warmUp() runs whenReady(this.material, "spice material",
  [this.meshes[0], false]), the crystals.js line 322 pattern.

## Risks

- NaN dt: the fatal old bug. Any gate that zeroes dt before
  character.update reopens it. This diff keeps dt untouched and gates
  timer state only. Reviewer check: grep the diff for dt assignment.
  The only new dt use is Math.min(dt, 0.1) inside spice.js.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers in both spice shaders, per
  SNOWFLOW_NOTES. Safe names listed above. Reviewer check: grep both
  new WGSL files for each banned word as a whole word.
- Stock materials: StandardMaterial in a scene with zero stock lights
  renders black or compiles late. This diff adds zero stock materials
  and zero lights. Reviewer check: grep spice.js for StandardMaterial
  and Light. Both must return zero hits.
- warmUp: a marker material outside the warm-up block compiles on the
  first live frame and can freeze or fail silently. The await at main
  line 184 area plus visible markers during the warm frames close
  this. A WGSL error then fails boot loudly through whenReady, behind
  the loading screen, where it belongs.
- Uniform mismatch: WGSL uniform names, the JS uniforms list and the
  setters must agree exactly, per SNOWFLOW_NOTES load-bearing values.
  Five uniforms, listed once above, checked by eye in review.
- HUD over black canvas: DOM paints even when WebGPU dies. Gate
  criteria below demand lit terrain and markers in frame.
- index.html churn: Step 3 UI reskin sits unpushed in index.html per
  PROGRESS.md. This diff leaves index.html alone. HUD DOM lives in
  spice.js, so Step 9 merges clean over Step 3 either way.
- Pointer lock loss mid run: timer keeps running while the player
  clicks back in. Accepted for Step 9. Pause on unlock is a later step.

## Screenshot gate criteria

Player POV shots in Anthony Chrome, in order. All four must pass.

1. Load, wait 10 seconds, no click: lit sand terrain, character,
   orange markers with beacons ahead, HUD reads 0 / 12 and 2:00.
   Timer still 2:00 proves the started flag holds.
2. Click once, ride 5 seconds: timer reads 1:55 or lower, terrain and
   track visible, camera follows. Black canvas fails the gate even
   with a live HUD.
3. Ride through a marker: count reads 1 / 12, marker respawns ahead
   with beacon visible over the next crest.
4. Console clean: zero WGSL compile errors, zero whenReady timeouts.

## Revert point

Step 9 lands as its own commit on top of the Step 8 green commit.
Revert that one commit on any gate failure. Last pushed green today:
Step 2 commit 538e17a per PROGRESS.md, with Step 1 exact copy 25e6800
as the floor. The diff touches two old files in four hunks plus three
new files, so revert stays mechanical.

## Verdict

Ship as proposed. One new system, custom WGSL markers, warmUp gated,
started flag on first click, timer after click only, dt untouched.
