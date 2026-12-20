# r7-077 Step 9 spice loop plus HUD, screenshot gate designer

Scope: design note only. Zero source files edited by this note. Role:
screenshot gate designer, so the gate shot list in section 5 is the
deliverable and the diff plan in section 3 exists to make every shot
decidable from one player POV frame.

Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, src/main.js (full, 298
lines), index.html (full), src/core/loading.js, src/core/input.js,
src/core/gpuUtil.js, src/spells/spellSystem.js, src/spells/spellLights.js,
src/spells/crystals.js, src/shaders/registry.js,
src/shaders/crystal.vertex.wgsl, src/shaders/lib/crystal.wgsl,
src/shaders/lib/spellLights.wgsl, terrain heightAt and clampToPlayArea,
docs/company/r5x-e04-spice-loop.md (prior loop numbers).

Current state per PROGRESS.md: Step 2b palette trim plus Step 3 UI reskin
gate PASSED in Anthony Chrome Dec 20 19:01 HKT. Step 4a stillsuit palette
pushing (c0f3038), Step 5 wake recolour pushing (eb53fd1), Step 6 spells
rename pushing. Step 9 lands after Steps 4a to 8 pass their own gates, in
order, as its own commit with its own gate.

One correction to carry forward: r5x-e04 was written against the broken
build and cites src/game/objectives.js. That file and that folder are
absent from the clean tree. Its loop numbers (5 active blooms, 12 in
120 s, 7 m collect radius, 95 to 175 m respawn band) survive as design
input. Its code citations do not.

## 1. Teach-back: original main loop

Boot, main.js lines 41 to 185: staged loading.phase calls, engine, scene
with zero stock lights (line 98, ambient black), sky solve, shadows,
depth prepass, terrain build, character at origin with y from
terrain.heightAt(0, 0), figure, spray, contact, wake, spells, post,
overlay, initInput. Spells register their light consumers at lines 154
to 157: terrain material, figure body and cloth, wake, spray.

Warm-up, lines 186 to 219: every system compiles behind the loading
screen. spells.warmUp plants real geometry near the character, three
real scene.render frames run at lines 212 to 215, then
spells.finishWarmUp clears the warm geometry. CrystalField.warmUp
documents why the geometry stays standing through those frames: isReady
builds the shader module, the render pipeline builds only when a
triangle goes through it, and hiding early moved a measured 156 ms hitch
onto the first cast.

Run loop, lines 222 to 285: dtMs clamped to 100 ms, dt equals 0 under
S.freezeTime, otherwise dtMs over 1000. Order per frame: pollInput,
character.update, clampToPlayArea, figure.update, contact.update,
rig.update, post.update, sky, shadows, spells.update, terrain.update,
figure.sync, wake.update, spray.update, scene.render, post.endFrame,
overlay.update, endFrame. loading.done runs after runRenderLoop starts
(line 287). The loop auto-starts. Click only requests pointer lock
(input.js lines 46 to 48). There is no started flag anywhere in the tree
today. SNOWFLOW_NOTES.md root cause 4 names this exact gap: a HUD timer
copied onto the auto-start flow runs before click.

dt state today: controller.js line 117 floors h to the range 1/240 to
1/30 (NaN guard commit 4ebf2bc), so the acceleration division at lines
144 to 145 can never divide by 0. Two holes remain for Step 9 to respect.
First, dt 0 still steps physics at h 1/240, so feeding a frozen dt into
the whole loop creeps the character. Second, NaN dt passes through
Math.max and Math.min unchanged. Step 9 therefore gates its own systems
with a started flag and its own dt guard, and leaves the rest of the
loop running exactly as the green build runs it. Freezing the whole loop
behind a title gate is the move that produced the black scene. It stays
out of this step.

## 2. Teach-back: hint DOM and spell light pool

Hint DOM: index.html line 178 holds the hint div, lines 156 to 172 hold
its CSS. Fixed, bottom centre, z-index 50, pointer-events none, opacity
0 until the show class lands. loading.js grabs it at module scope
(line 12), done() adds show after the boot fade starts (line 37), and a
6000 ms timeout removes the boot root and the show class together
(lines 38 to 41). Boot ids view, boot, boot-bar, boot-phase, hint, nogpu
are frozen per SNOWFLOW_NOTES.md. The overlay (src/ui/overlay.js) builds
its own DOM in JS at z-index 80, hidden until F1. HUD space between hint
50 and overlay 80 is free, and DOM stays live over a black canvas, which
is why HUD evidence alone never passes a gate.

Spell light pool: spellLights.js holds four slots in two preallocated
Float32Arrays, pos as xyz plus radius, col as rgb plus intensity.
begin() zeroes the count. add() drops silently once full, and drops
zero intensity or zero radius. apply(material) uploads both arrays whole
plus the count. spellSystem.update runs the load-bearing order: lights
begin (line 167), dispatch input, update all five spells so they declare
lights and write brushes, then apply the pool to every registered
consumer (lines 185 to 189), then water and crystals update. Consumers
shade through the snowSpellLights WGSL include, contract at the top of
lib/spellLights.wgsl: spellLightPos, spellLightCol, spellLightCount,
with snowShading included first. SPELL_LIGHT_UNIFORMS in spellLights.js
is the JS side of that contract, spread into each consumer material
constructor so the lists cannot drift.

Consequence for spice: a marker light declared outside the window
between begin() and the consumer apply loop either gets wiped by the
next begin or arrives after terrain already received last frame arrays.
The declaration point has to sit inside spellSystem.update, after the
five spells update and before the consumer loop. Section 3 adds one hook
line at exactly that point. Pool contention is real: Bloom declares two
lights, so a busy frame can fill all four slots before spice declares.
add() dropping the spice light in that frame is the designed failure.
The marker stays emissive and readable, the sand pool light returns the
next quiet frame.

Marker template: CrystalField is the pattern to clone. One Mesh, one
draw, position attribute carrying (index, vertex, 0) with zero real
geometry, a RawTexture RGBA float data texture with one column per
instance, a ShaderMaterial in WGSL, renderingGroupId 1, blended with
depth write forced, backFaceCulling false, warmUp planting one live
instance and leaving it standing through the warm frames, finishWarmUp
zeroing the texture after those frames. Dead instances collapse to
their base point through zero growth. Registry entries follow the
crystal naming: crystalVertexShader and crystalPixelShader keys in
registry.js SHADERS, material constructed with vertex and fragment names
crystal and crystal.

## 3. Exact proposed diff

New files:

- src/game/spice.js: SpiceField class plus HUD wiring. CPU state in
  preallocated Float32Arrays, zero per-frame allocation, matching house
  style. Constants: SPICE_ACTIVE 5, SPICE_GOAL 12, SPICE_TIME 120,
  COLLECT_RADIUS 7, RESPAWN_MIN 95, RESPAWN_MAX 175, RECYCLE_DIST 280.
- src/shaders/spice.vertex.wgsl and src/shaders/spice.fragment.wgsl:
  custom WGSL only. Zero stock materials anywhere in the diff. The scene
  has zero stock lights, so a StandardMaterial marker would shade black
  even before the warm-up question.

Marker geometry, one lattice per bloom, position attribute as
(bloomIndex, vertexIndex, 0): a floating octahedron core (6 vertices,
8 triangles) centred 2.4 m over ground, plus a flat ground ring
(16 segments, 32 vertices, 16 quads) at radius 3 m lifted 0.15 m over
the sampled ground height, plus a thin vertical beacon quad pair from
ring to 14 m so the bloom reads over a dune crest. Data texture 5
columns by 2 rows: row 0 xyz ground point plus scale, row 1 pulse phase,
state (0 dead, 1 live, 2 collected flash), seed, spare. Vertex shader
builds world position from the texture, bobs the core on spiceTime plus
phase, collapses scale 0 blooms to the ground point. Fragment shader:
emissive orange core with fresnel rim, ring alpha fading to the rim,
beacon alpha fading with height and distance, pulse keyed to spiceTime.
Uniforms, declared identically in WGSL and in the JS constructor list,
each with a setter in _pushUniforms: viewProjection (Babylon supplied),
cameraPos, spiceTime, plus SPELL_LIGHT_UNIFORMS spread. Samplers:
spiceTex only. The fragment includes snowShading then snowSpellLights
so the core answers spell light like every other surface. No shadow
caster registration and no depth prepass registration in v1: the marker
is emissive, and the gate checks close-range sharpness before anyone
pays for prepass plumbing.

Identifier discipline in both WGSL files: banned reserved words per
SNOWFLOW_NOTES.md are patch, filter, pass, sample, type, match, move,
final, common. Spice identifiers stay clear of the whole list:
spiceGlow, ringFade, beaconFade, coreLocal, bloomState. Builtin names
stay unshadowed: no variable named distance, length, normalize, clamp,
mix, step. Uniform names match the JS list character for character.

Edits to existing files, each one small and anchored:

1. src/shaders/registry.js: two raw imports beside the crystal imports,
   two SHADERS entries spiceVertexShader and spicePixelShader beside
   the crystal entries.
2. src/spells/spellSystem.js: constructor gains this.onDeclareLights
   set to null. update gains two lines between the spell update loop
   (line 172) and the consumer apply loop (lines 185 to 189): if the
   hook exists, call it. Nothing else in the file changes.
3. index.html: HUD divs and CSS only, boot ids untouched. Section 4
   gives the exact plan.
4. src/main.js, five insertion points:
   - Import SpiceField beside the SpellSystem import (line 29).
   - Construct after spells.addConsumers (after line 157):
     const spice = new SpiceField(scene, terrain, spray); then
     spells.onDeclareLights = () => spice.declareLights(spells.lights);
   - Warm-up: await spice.warmUp() after spells.warmUp (line 203 to
     205 block). warmUp plants bloom 0 live at the first chain position,
     pushes uniforms, awaits whenReady on the material with the mesh,
     label spice material. The mesh stays visible through the three
     warm frames. spice.finishWarmUp() goes directly after
     spells.finishWarmUp() (line 219) and spawns the real opening
     chain, so the first player frame already holds five blooms.
   - Started flag beside prev and time (lines 222 to 223):
     let started = false; Inside the loop after pollInput: if input
     locked and started is false, started becomes true. Polling the
     existing input.locked flag avoids a new event listener and reuses
     the pointer lock click the hint already teaches.
   - Per frame after spells.update (line 252): spice.update(dt,
     character, started && input.locked). Collect checks, respawn,
     recycle, HUD text, and the clock all live inside that call.
     declareLights runs separately through the hook during
     spells.update, earlier in the same frame, reading positions from
     the previous spice.update. One frame of light lag at surf speed is
     0.8 m at most, inside a 9 m radius pool. Acceptable, and the gate
     cannot see it.
   - SNOWFLOW handle (lines 292 to 296) gains spice, for the console
     gate shortcuts in section 5.

Loop rules inside spice.update: dt guard first line, if dt fails the
dt greater than 0 test, return. That single test rejects 0, negative,
and NaN, since every comparison with NaN is false. Then clamp dt to a
0.05 ceiling for the clock. Clock and collect run only while the
running argument is true, meaning started and pointer locked. Esc
unlock pauses the run and the HUD shows the paused state. Collect test:
horizontal distance from character position to each live bloom under
7 m. On collect: count increments, spray.emit fires a 24 grain sand
burst at the core (existing SprayField pipeline, zero new compile
surface), bloom respawns ahead. Respawn heading blends velocity
direction at speed over 8 m/s with facing below that, cone plus or
minus 0.55 rad easing to 0.38 at sprint, distance 95 to 175 m, spawn
clamped inside radius 560 so the PLAY_RADIUS 620 wall never eats a
bloom, y from terrain.heightAt. Heading normalise guards length under
0.001 by falling back to facing, so a stationary collect can never
divide by zero. Blooms left over 280 m behind recycle ahead through the
same respawn path. Win at count 12, timeup at clock 0, both set state
ended, HUD message shows, R keydown restarts through one listener
registered in the SpiceField constructor. KeyR is unused in input.js
today. Restart resets count, clock, and the opening chain, and started
stays true.

Opening chain: camera yaw starts at 2.4 rad (camera.js line 51),
forward equals (sin 2.4, cos 2.4), roughly (0.68, negative 0.74).
Character spawns at origin. Five blooms along that forward at 30, 55,
85, 120, and 155 m, with small lateral offsets alternating sign. The
30 m bloom with its 14 m beacon sits inside the opening frame, which is
what makes gate shot G1 decidable without hunting. r5x-e04 opened at
45 m for pacing. 30 m trades a little pacing for a gate frame that
proves the marker renders, and the first collect lands inside the first
surf line.

declareLights(lights): finds the nearest live bloom within 30 m of the
character, declares one light at core height, radius 9, colour
(1.0, 0.45, 0.08), intensity 1.2 with a slow pulse, then calls
lights.apply on the marker material so the marker receives the final
pool for the frame, spice light included. One slot maximum, ever. The
terrain consumer apply runs right after the hook, so the sand pool
under the bloom and the marker glow agree in the same frame.

## 4. HUD DOM plan

index.html gains two divs after the hint div (line 178) and one CSS
block after the hint CSS (line 172). Boot markup and ids unchanged.
Hint text unchanged in this step.

- #hud: fixed top centre, z-index 60, pointer-events none, centred
  text, existing palette vars only (--frost text, --accent for the
  count, --frost-dim for labels). Two spans: #hud-count and #hud-clock,
  tabular numbers, letter spacing matching the hint style. Pre-start
  text: CLICK TO START, COLLECT 12 SPICE. Running text: SPICE 3 / 12
  and clock 1:47. Paused text adds PAUSED. Ended text moves to the
  message div.
- #hud-msg: fixed centre, z-index 61, pointer-events none, larger
  letterspaced line, opacity transition 300 ms, show class pattern
  copied from the hint. Collect toast: SPICE 3 / 12 for 1.2 s. Win:
  THE SPICE MUST FLOW, with R TO RIDE AGAIN under it. Timeup: THE
  DESERT KEEPS ITS SPICE, same restart line.

JS side: SpiceField constructor caches the four elements by id, writes
textContent only when the displayed string changes. Clock string
changes once per second. Count changes on collect. Zero DOM writes on
a steady frame. HUD reads state, never drives it, so a HUD bug can
never stall the loop. The one exception to verify at the gate: HUD
visible over a black canvas means the canvas failed and the HUD is
lying by omission. Every gate shot judges canvas and HUD together.

## 5. Screenshot gate criteria

Anthony Chrome, player POV, one shot per line. Every line is binary.
Any fail reverts the Step 9 commit whole. Build success and HUD text
alone pass nothing, per SNOWFLOW_NOTES.md.

- G1 opening frame, load plus 3 s, no click yet: sand dunes with golden
  ridges, hooded character centre, SANDWORM boot gone, HUD pre-start
  line visible top centre, hint visible bottom, nearest spice beacon
  and core visible ahead of the character, clock showing 2:00 and
  holding. Fail signs: black canvas, missing marker, clock already
  under 2:00, HUD overlapping the hint.
- G2 started frame, click once, wait 5 s: pointer locked, HUD shows
  SPICE 0 / 12 with clock at 1:55 or lower, character and dunes
  unchanged in quality from G1. Proves the started flag and the clock
  gate. Fail sign: clock still 2:00 after 5 s locked, or clock moved
  before the click in G1.
- G3 approach frame, surf toward the first bloom, shot inside 20 m:
  core large and orange with rim light, ground ring readable on the
  sand, warm light pool on the sand under the bloom, wake or footprint
  track behind the character, HUD count still 0. Fail signs: marker
  black or white, ring floating visibly off the slope, hard square
  edges on the beacon, sand pool missing at close range.
- G4 collect frame, ride through the bloom centre, shot within 1 s:
  HUD count reads SPICE 1 / 12, toast visible, collected bloom gone
  from its spot, next beacon visible ahead. Fail signs: count still 0
  after crossing the ring, bloom still standing behind, frame hitch
  visible as a frozen duplicate track.
- G5 contention frame, beside a bloom inside 15 m, press 3 for Spice
  Blow, shot at peak: spell effect lit, marker still emissive orange,
  terrain lit, no black frame, no freeze. Proves pool-full drop stays
  graceful. Fail sign: marker goes dark or the frame dies.
- G6 end state frame, console SNOWFLOW.spice.debugFinish(true), shot
  immediately: win message centre screen, HUD count 12 / 12, scene
  still rendering behind the message. Then press R, second shot: HUD
  back to SPICE 0 / 12 and 2:00, opening chain beacon ahead. The debug
  shortcut exists so the gate never waits out a 120 s run or a full
  12 collect ride. debugFinish ships in the same commit and stays
  console-only. Fail signs: message missing, R leaves stale count or
  clock, restart spawns blooms behind the character.
- G7 regression frame, press F1, then 1 for Crescent Surge: overlay
  opens over the HUD without covering the count line, spell casts,
  hint has faded after its 6 s, HUD persists. Fail signs: overlay
  broken, spell dead, HUD gone with the hint.

Gate evidence pack: seven shots minimum, G6 counts as two. Each shot
named with its G number. Parent compares G1 against the Step 2b plus
Step 3 pass frame for terrain and character quality before judging the
new elements.

## 6. Risks

- NaN: three entry points, each guarded in section 3. dt 0 or NaN hits
  the dt greater than 0 test and returns before any state moves.
  Heading normalise at zero speed falls back to facing. heightAt clamps
  its sample indices, so a spawn near the play wall returns a finite
  height. Pulse phase wraps with modulo so spiceTime growth never
  feeds a huge sin argument. Residual risk: character position itself
  going NaN would poison collect distance silently and blooms would
  simply never collect. That failure belongs to the controller guard
  already landed, and G4 catches it as count stuck at 0.
- Reserved WGSL words: the patch incident cost a full debug round.
  Section 3 lists the banned set and the chosen identifiers. Reviewer
  greps both new WGSL files for the banned list as whole words before
  push. A compile failure here surfaces as warmUp rejecting with the
  25 s timeout message from gpuUtil.js, boot stuck on compiling
  pipelines, which G1 reads instantly.
- warmUp: marker mesh hidden during the warm frames repeats the
  crystal 156 ms lesson on the first collect respawn instead of the
  first cast. The plan keeps bloom 0 standing through the three warm
  frames and spawns the chain in finishWarmUp. Reviewer checks the
  await spice.warmUp line sits inside the warm block and
  spice.finishWarmUp sits after the warm frames, mirroring spells.
- Stock materials: zero in the diff, verified by grep for
  StandardMaterial and PBRMaterial across the changed files before
  push. The clean tree has none today. The marker is ShaderMaterial
  WGSL like every other surface.
- Uniform drift: JS list, WGSL declarations, and setters are three
  copies of one contract. SPELL_LIGHT_UNIFORMS spread covers the pool
  trio. cameraPos and spiceTime get checked by eye against both files
  in review. A missing setter leaves a zero uniform: spiceTime frozen
  at 0 kills the pulse and bob while everything else renders, which G3
  catches as a static marker. Compare two G3-style frames a second
  apart if the still looks ambiguous.
- Light pool order: hook placement is the whole mechanism. If the hook
  call lands after the consumer loop in a future edit, terrain loses
  the spice pool while the marker keeps it, and G3 fails on the missing
  sand pool. The spellSystem edit stays at two lines so review can see
  the placement at a glance.
- Timer honesty: clock runs only while started and locked. Screenshot
  tools that break pointer lock pause the run, which protects the
  player and can confuse the gate. G2 specifies 5 s locked before the
  shot for exactly this reason. HUD PAUSED text makes the state
  visible in any frame.
- Depth prepass absence: marker writes no prepass depth, so DoF and
  SSR treat marker pixels as background. At collect range the core may
  soften. G3 judges it. Fix, if needed, is a later step cloning
  crystalPrepass, with its own gate.
- Ring on slope: flat ring at sampled centre height can clip into a
  steep face on one side and float on the other. Radius 3 m keeps the
  error small on dune faces the character can surf. G3 judges it.

## 7. Revert point

Step 9 is one commit on top of the Step 8 gate-pass commit, hash
recorded in PROGRESS.md at push time. Revert is git revert of that
single commit. Added files src/game/spice.js and the two spice WGSL
files leave with it. Edited files main.js, registry.js, spellSystem.js,
and index.html return to their Step 8 state. No palette values, sun,
exposure, deformation channels, or boot ids change in this step, so the
revert restores the last green build exactly. Last fully green gate
today: Step 2b plus Step 3, passed Dec 20 19:01 HKT, with Steps 4a to
8 each holding their own gate before Step 9 starts.
