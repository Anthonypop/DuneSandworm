# r7-073 Step 9 spice loop plus HUD, NaN guard audit

Role: NaN guard auditor. Slice: Step 9 spice loop plus HUD.
Verdict: GO with the plan below. One hard constraint shapes the design: the
started flag gates the spice clock only, and the world loop keeps running
exactly as the original runs it.

## Teach-back of the original code

### Main loop, src/main.js

- Boot order: device, sky solve, shadows, depth prepass, terrain build,
  character controller at origin with y from terrain.heightAt(0, 0), figure,
  spray, contact, wake, SpellSystem, post chain, overlay, input.
- spells.addConsumers(terrain.material, figure.bodyMat, figure.clothMat,
  wake.material, spray.material) registers every surface a spell can light.
- Warm-up runs behind the loading screen: terrain, figure, spray, wake and
  spells each get a warmUp call, sky and post passes get whenReady, then
  three real scene.render() frames run, then spells.finishWarmUp() clears
  the warm-up geometry that had to stand through those frames.
- engine.runRenderLoop starts before loading.done() resolves, so frames run
  behind the boot fade. Per frame: dtMs = now - prev, clamped at 100 ms on
  the high side only. dt = S.freezeTime ? 0 : dtMs / 1000. time += dt.
- Update order per frame: pollInput, character.update(dt, rig),
  clampToPlayArea, figure.update, contact.update, rig.update, post.update,
  sky, shadows, spells.update, terrain.update, figure.sync, wake.update,
  spray.update, scene.render, overlay.update, endFrame.
- No started flag exists today. Click only requests pointer lock
  (src/core/input.js line 46). Any timer added naively starts counting
  during the boot fade. This matches root cause 4 in SNOWFLOW_NOTES.md.

### dt and NaN, the audited surface

- controller.js line 117 already carries the guard from commit 4ebf2bc:
  h = min(max(dt, 1/240), 1/30). The acceleration division at lines 144
  and 145 divides by h, and h can never reach 0 through this path.
- expDamp(cur, target, rate, dt) in camera.js line 234 returns cur
  unchanged at dt 0, since exp(0) equals 1. dt 0 is arithmetically safe
  there. dt NaN poisons the result forever, since every later damp keeps
  NaN. Same shape in figure.js damp() and angleDamp().
- figure.js line 233 and cloth.js line 369 use h = min(dt, 1/30), which
  admits h = 0. Their maths survives h = 0 (multiplication and damp
  identity). Camera springDamp uses h = min(dt, 1/45) at camera.js 248.
- freezeTime deliberately feeds dt 0 to the whole loop. Step 9 must treat
  dt 0 as a legal frozen frame and skip its own integration, so the
  settings freeze keeps working with spice on screen.
- heightfield clampToPlayArea computes d = hypot(v.x, v.z) and only acts
  when d > r. A NaN position makes the comparison false and passes
  through untouched. heightAt with NaN input indexes the CPU mirror with
  NaN floors. Spice code therefore validates finite inputs before either
  call, and never trusts a position it computed itself without a check.
- Grep result: zero StandardMaterial or PBRMaterial anywhere in src/.
  The custom WGSL rule for Step 9 continues an unbroken house pattern.

### Hint DOM, index.html and src/core/loading.js

- Boot DOM ids are frozen: view, boot, boot-bar, boot-phase, hint, nogpu.
- #hint sits bottom centre, z-index 50, pointer-events none, opacity 0
  until the .show class lands. loading.done() adds .show after the bar
  lands, then removes the boot node and the .show class after 6000 ms.
- Hint text today: click to look, wasd to move, spells 1 to 5, f1
  settings. Step 9 adds one clause for spice and keeps the id, classes
  and timing untouched.

### Spell light pool, src/spells/spellLights.js and spellSystem.js

- Four slots, two pre-allocated Float32Arrays, zero per-frame allocation.
  MAX_SPELL_LIGHTS = 4 must match SPELL_LIGHT_MAX in lib/spellLights.wgsl.
- spells.update() calls lights.begin() first, spells declare lights
  during their update, then lights.apply() pushes the pool into every
  registered consumer. add() drops silently past four slots and drops
  intensity or radius at or below 0.
- Ordering consequence for spice: a spice light declared before
  spells.update() gets wiped by begin(). A spice light declared after
  spells.update() reaches only materials spice applies to by hand, so
  terrain, robe, wake and spray would miss it. V1 therefore takes zero
  pool slots. Markers glow through their own fragment shader. A pooled
  spice light needs a spellSystem hook and belongs in its own later diff.

### Warm-up pattern, crystals.js as the template

- ShaderMaterial with shaderLanguage WGSL, attributes list, uniforms
  list, samplers list. Uniform names in WGSL, the JS uniforms list and
  the onApply setters must agree exactly, per SNOWFLOW_NOTES.md.
- warmUp plants real geometry, leaves the mesh visible, pushes uniforms,
  awaits whenReady(material, label, [mesh, false]). finishWarmUp runs
  after the three warm frames in main.js. whenReady rejects after 25 s,
  which turns a WGSL compile error into a loud boot failure behind the
  loading screen. That failure mode is the safe one.
- registry.js maps names to sources: spice needs spiceVertexShader and
  spicePixelShader entries plus two ?raw imports, registered before any
  spice material is constructed. registerShaders() already runs early in
  boot, so only the registry entries are new.

## Proposed diff, exact

Five files touched, two files created, one commit, own screenshot gate.

### 1. index.html, HUD DOM plus CSS

Add after #hint, keeping every frozen id as is:

    <div id="spice-hud">
        <span id="spice-count">spice 0 / 12</span>
        <span id="spice-time">0:00</span>
        <span id="spice-msg" aria-live="polite"></span>
    </div>

CSS: position fixed, left 28px, bottom 38px, z-index 50, pointer-events
none, same 10px letterspaced uppercase treatment as #hint, colour from
the existing --frost and --accent vars, opacity 0 until .show. Hint text
gains one clause: "collect the spice". No other DOM change.

### 2. src/shaders/spice.vertex.wgsl and spice.fragment.wgsl, new

- Vertex: attribute position, uniforms world, viewProjection, spiceTime,
  spicePhase. World position from world matrix, gentle scale pulse from
  sin(spiceTime * 2.0 + spicePhase). Varyings vWorld and vPulse.
- Fragment: uniforms spiceTint, spiceGlow. Flat emissive amber with a
  brighter core from vPulse, alpha 1, depth write on, rendering group 1
  with the opaque scene. Spice reads as a glowing crystal through
  brightness alone, so no pool slot and no alpha sorting enter the diff.
- Identifier audit: spiceTint, spiceGlow, spiceTime, spicePhase, vWorld,
  vPulse, markerCore. Banned reserved words stay unused: patch, filter,
  pass, sample, type, match, move, final, common, varying outside the
  Babylon dialect. The word patch appears nowhere, including comments
  that name variables.

### 3. src/shaders/registry.js

Two ?raw imports and two SHADERS entries: spiceVertexShader,
spicePixelShader. Nothing else moves.

### 4. src/game/spice.js, new, SpiceLoop class

- Constructor(scene, terrain): builds one shared ShaderMaterial, twelve
  octahedron meshes sharing it, deterministic spawn ring from a seeded
  LCG so every boot places spice identically and screenshots compare
  cleanly. First marker sits 6 m ahead of spawn so the gate screenshot
  shows one without walking. Each spawn y = terrain.heightAt(x, z) + 0.9,
  with a finite check and character height as fallback.
- warmUp(): marker zero visible, uniforms pushed, await
  whenReady(material, "spice material", [mesh0, false]). Markers stay
  visible through the three warm frames, so the real pipeline binds.
  finishWarmUp() is a no-op kept for symmetry with spells, since the
  warm geometry is the real geometry.
- update(gameDt, characterPos): the NaN guard lives here.
  - if (!(gameDt > 0)) return after pushing uniforms once. This single
    test rejects 0, negative values and NaN in one branch, since every
    comparison with NaN is false.
  - elapsed += gameDt. Bob and spin integrate from elapsed, so a frozen
    frame freezes markers mid-pulse instead of snapping them.
  - Collect test per live marker: dx, dz, dist2 = dx*dx + dz*dz,
    collect when dist2 < 4.84 (2.2 m radius). Squared distance keeps
    sqrt and division out of the hot path entirely.
  - characterPos finite check at entry: Number.isFinite on x and z,
    early return on failure. A poisoned character position then costs
    one skipped spice frame and nothing more.
  - Respawn after 20 s at the next LCG ring point, heightAt guarded as
    in the constructor.
  - HUD writes only on change: count text on collect, time text when
    the whole second rolls, message text on collect and on reaching 12.
    Per-frame textContent writes stay out.
- Zero allocation per frame: pre-allocated marker records, reused
  scratch numbers, matching the spell pool house style.

### 5. src/main.js, wiring plus started flag plus dt guard

- Import SpiceLoop. Construct after spells, before post chain.
- await spice.warmUp() beside spells.warmUp, inside the compiling
  pipelines phase. spice.finishWarmUp() beside spells.finishWarmUp().
- Started flag: let started = false beside prev and time. One canvas
  click listener sets started = true once. Pointer lock already rides
  the same click in input.js, so the first click starts the clock and
  locks the mouse together.
- dt guard at the top of the loop, three lines:

    const rawDt = S.freezeTime ? 0 : dtMs / 1000;
    const dt = Number.isFinite(rawDt) ? Math.max(0, rawDt) : 0;
    const gameDt = started ? dt : 0;

  World systems keep receiving dt exactly as today, so the title period
  behaves identically to the proven original and root cause 1 stays
  buried. Spice alone receives gameDt, so the timer and collect logic
  wait for the first click. dtMs also gains a low-side clamp through
  Math.max, closing the negative-dt hole the original leaves open.
- spice.update(gameDt, character.position) after clampToPlayArea and
  before figure.update, so collect tests use the clamped position.
- HUD .show lands with the hint in loading.done() timing, or spice adds
  its own class in the same frame main.js calls loading.done(). Pick
  the second: loading.js stays untouched in this diff.
- Expose spice on globalThis.SNOWFLOW for console checks at the gate.

## Risks

1. NaN through dt. Covered three deep: main.js finite clamp, gameDt
   gate, spice update early return on !(gameDt > 0). Controller guard
   from 4ebf2bc remains the fourth layer for the world.
2. NaN through spawn maths. LCG output is bounded by construction,
   heightAt results get finite checks, collect maths uses squared
   distance with no division. The one division in the class is the
   timer display, elapsed over 60, with elapsed finite by induction
   from the dt guard.
3. Reserved WGSL words. Identifier list audited above. The patch trap
   from the black scene is the named hazard; grep the two new shader
   files for the banned list before pushing.
4. warmUp gaps. Marker material compiles behind the loading screen with
   real visible geometry through the warm frames, following crystals.
   A compile error rejects whenReady and fails boot loudly, which beats
   a silent black scene every time.
5. Stock materials. Zero in the diff. One ShaderMaterial, custom WGSL,
   scene ambient stays black and irrelevant.
6. Spell pool starvation. V1 takes zero slots, so five spells keep all
   four lights. Spice glow is emissive only. Acceptable for the loop
   gate; pooled light is a later diff with a spellSystem hook.
7. HUD over black canvas masking failure. HUD is DOM and stays live
   when the canvas dies, exactly as in the black scene incident. Gate
   criteria below therefore demand visible terrain and character in
   every frame, with HUD presence counting for nothing alone.
8. Timer starting early. Started flag plus gameDt covers it. Gate
   checks the clock reading 0:00 in a pre-click screenshot taken after
   the boot fade, then advancing after click.
9. Depth prepass. Markers skip prepass registration in v1, like spray.
   Screen-space passes then see terrain depth behind markers, a minor
   visual cost at marker size. Register later if the gate shot shows
   halos worth fixing.

## Screenshot gate criteria, Anthony Chrome, player POV

1. Boot lands on SANDWORM title, then dunes, golden ridges, hooded
   character, footprint track. Scene matches the Step 2b plus Step 3
   gate frame. Any black canvas fails the step outright.
2. Pre-click frame after boot fade: spice HUD visible bottom left,
   count 0 / 12, clock 0:00, one amber marker visible ahead of the
   character. Wait ten seconds, second pre-click frame still reads
   0:00. This pair proves the started flag.
3. Click, walk W into the first marker: count reads 1 / 12, message
   shows, marker gone, clock advancing, track behind character.
4. Cast each spell 1 to 5 near a marker: spells still light terrain
   and character, marker glow steady, frame rate holds, no hitch on
   first cast of any spell.
5. Freeze time in settings with markers on screen: markers hold pose,
   clock holds, scene stays lit. Unfreeze resumes cleanly.
6. Console clean: zero WGSL compile errors, zero NaN warnings, spice
   handle present on SNOWFLOW with finite elapsed.

## Revert point

Last green gate: Step 2b plus Step 3, commits cbfb94a, 86ed9a8,
d9bf293, with Step 4a c0f3038 and Step 5 eb53fd1 pushing after it.
Step 9 lands as its own commit on top of whatever gate is green when
it ships. On any gate failure, revert the Step 9 commit alone. The dt
guard commit 4ebf2bc and the palette and UI commits stay in place
through every revert scenario.
