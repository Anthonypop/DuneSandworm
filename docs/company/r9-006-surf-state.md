# r9-006 surf-state: worm visibility tied to RMB surf

## Verdict

Gate the worm on `controller.surfActive` as the target of a new eased
`_presence` value inside `src/worm/worm.js`, and spend that presence on a
burial sink offset in the spine writer. Keep the spine simulation running
while hidden. Visibility then follows Anthony's order literally (worm only
while right-click surf is held), emergence reads as a breach from under the
sand, and exit reads as a dive. A bare `isVisible` toggle on any existing
threshold still pops a 63 m tube into frame in one frame.

## Evidence

- Input: `input.surf` starts `false` (`src/core/input.js:21`), sets `true`
  on `mousedown` button 2 under pointer lock (`src/core/input.js:68-71`),
  clears on `mouseup` (`src/core/input.js:73-75`), on pointer-lock loss
  (`src/core/input.js:52-57`) and on window blur (`src/core/input.js:109-113`).
  Focus loss therefore dives the worm for free through the same path.
- Controller: `surf` starts 0 and `surfActive` starts `false`
  (`src/character/controller.js:57-59`). Each frame copies the raw button
  into `surfActive` (`controller.js:120`) and eases `surf` toward 1 at rate
  2.6 and toward 0 at rate 3.4 via `expDamp` (`controller.js:123`;
  `expDamp` itself at `src/core/camera.js:234-236`). Crossing times on
  entry: 0.02 at about 8 ms, 0.06 at about 24 ms, 0.5 at about 267 ms,
  0.98 at about 1.5 s. On exit: 0.5 at about 204 ms, 0.06 at about 827 ms,
  0.02 at about 1.15 s.
- Physics and gait switch at `surf > 0.5` (`controller.js:128`,
  `controller.js:260`). That threshold carries a 267 ms delay and flickers
  on short taps, so it suits locomotion and fails as a visibility gate.
- Existing wake gates, for calibration: snow contact splats surf above 0.02
  and walk below 0.98 (`src/character/snowContact.js:77-78`); the wake mesh
  records samples at `surf > 0.06 && speed > 1.6` (`src/vfx/surfWake.js:281`)
  and shows at `maxAmp > 0.01` (`surfWake.js:294`); plume spray needs
  `surf >= 0.15 && speed >= 3.0` (`surfWake.js:451`). Every one of these
  fades in through amplitude or strength. None toggles a full-size mesh.
  The worm needs the same treatment, with sink depth playing the amplitude
  role. The speed terms stay out: Anthony's order keys on the button, and a
  standstill RMB hold should still summon the worm.
- Current worm visibility ignores surf entirely. The mesh starts hidden
  (`src/worm/worm.js:39`), then `_upload()` sets `mesh.isVisible = true`
  unconditionally on every finite upload (`worm.js:144`), and `warmUp()`
  calls `_upload()` before first frame (`worm.js:259-261`). That pair
  explains the slab overhead at spawn with zero input.
- Spine geometry: head target sits 11 m ahead of the rider at terrain height
  plus 1.05 m (`worm.js:147-154`); body length is 63 m
  (`src/worm/wormGeometry.js:6`) with max radius 2.75 m at 1.2 m arc
  (`wormGeometry.js:10-13`). Head top therefore rides about 3.8 m above
  ground and head bottom about 1.7 m under it. Full burial needs a sink of
  4.2 m (1.05 centre height + 2.75 radius + 0.4 margin).
- Shadow and prepass casters hold the same mesh in render lists
  (`src/render/shadows.js:153-163`, `src/render/depthPass.js:111-115`), and
  all three vertex paths share `wormSkinPoint` over the spine texture
  (`src/shaders/lib/worm.wgsl:19-34`). A sink written into spine Y therefore
  moves beauty, shadow and prepass together, with zero shader edits.

## Exact proposed change (worm.js only, one commit)

1. Constructor, beside `this._mouth = 0` (`worm.js:44`): add
   `this._presence = 0;`
2. In `update(dt, cameraPos)`, after the controller validity check
   (`worm.js:206-209`), ease presence toward the raw button state:
   `const want = ch.surfActive ? 1 : 0;`
   `this._presence += (want - this._presence) * (1 - Math.exp(-(want ? 2.2 : 2.8) * simDt));`
   Entry reaches 0.69 in about 0.53 s and 0.95 in about 1.36 s. Exit reaches
   0.05 in about 1.07 s. The worm breaches slightly ahead of the surf blend
   reaching full, which sells cause and effect.
3. In `_writeSpine()`, after the undulation Y term and before the texture
   write (`worm.js:188-190`), apply an arc-staggered sink so the head
   breaches first and the tail follows:
   `const local = Math.min(Math.max(this._presence * 1.45 - (arc / WORM_LENGTH) * 0.45, 0), 1);`
   `const eased = local * local * (3 - 2 * local);`
   `y -= (1 - eased) * 4.2;`
   At presence 1 every station has local 1 and sink 0, so surf riding
   geometry stays identical to today. At presence 0 every station sinks the
   full 4.2 m under its terrain-following spine height.
4. In `_upload()`, replace the unconditional `this.mesh.isVisible = true;`
   (`worm.js:144`) with `this.mesh.isVisible = this._presence > 0.02;`
   At presence 0.02 the head sink still measures about 4.19 m, so the
   visible flag flips while the body sits fully underground. Both
   directions cross the threshold invisibly. `warmUp()` then leaves the
   mesh hidden at spawn with no extra code, since presence starts 0.
5. Leave history recording, head tracking and `sync()` running while
   hidden (`worm.js:211-232`). The spine stays glued to the rider's facing
   during walk, so the breach happens at the live head target 11 m ahead
   with zero stale-spine snap. Cost is one 96-station texture upload per
   frame, already paid today. Skip the upload only as a later optimisation,
   paired with a history reseed on the rising edge.

Short taps behave sanely under these values: a 100 ms tap peaks presence
near 0.20, the head rises partway through its sink, then settles back. The
read is a half breach, which matches a half-hearted summon.

## Top risk

Shadow leakage during the dive. The shadow cascades render the mesh from
their own render lists (`shadows.js:153-163`), so the check is whether
Babylon skips `isVisible = false` meshes inside render-target lists in this
build, and whether the sun-side depth of a partly sunk body darkens sand
ahead of the visible breach. The sink argument says terrain wins the depth
contest once the body sits under the surface, and a growing shadow during
breach arguably helps the effect. Verify on screen before trusting either
claim. Secondary risk: on a steep dune face the uniform 4.2 m sink is
measured from each station's own terrain-following Y, so burial holds
locally; a crest crossing mid-body could still expose a flank segment
early. The arc stagger masks most of that.

## Test

1. Spawn, touch nothing, screenshot: no worm, no worm shadow, overlay surf
   reads 0. This closes the gate failure frame.
2. Hold RMB from standstill, capture frames at about 0.25 s, 0.53 s and
   1.4 s: head breaches first ahead of the rider, body follows in arc
   order, full height by the third frame, wake groove already running
   under it (wake gate opens near 24 ms at speed).
3. Release RMB at full surf speed: worm dives over about 1 s while the
   rider coasts, wake keeps recording until surf falls under 0.06 near
   827 ms, then both effects end with no one-frame disappearance.
4. Tap RMB for about 100 ms three times: partial breach and settle each
   time, no full-height flash, no shadow pop.
5. Hold RMB, press Esc to drop pointer lock: worm dives via the
   `input.surf` clear at `input.js:55`, rider returns to walk.
6. Walk 30 s with turns, then hold RMB: breach lands 11 m ahead of current
   facing, proving the hidden spine tracking stayed live.

## Live tree check during writing

While this note was being written, `src/worm/worm.js` gained an `_emerge`
implementation matching this design: surf-gated state at `worm.js:43`,
visibility at `_emerge > 0.015` (`worm.js:145`), arc stagger
`_emerge * 1.35 - t * 0.35` (`worm.js:194`), target from `ch.surfActive`
with rates 1.5 in and 2.1 out (`worm.js:224-228`), warm-up compile at full
emerge then reset to 0 (`worm.js:290-298`). Line references above describe
the file as first read this round. Remaining delta worth one decision:
entry rate 1.5 puts head-full near 0.90 s, slower than the 0.53 s proposed
here, so the rider reaches surf physics (267 ms) well before the head
breaches. Raise entry rate toward 2.2 if screenshot test 2 shows the rider
surfing on empty sand. Exit rate 2.1 and threshold 0.015 sit inside the
tolerances proposed above.
