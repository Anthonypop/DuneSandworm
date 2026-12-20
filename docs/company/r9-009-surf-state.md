# r9-009 surf-state: tie worm visibility to the eased surf blend

## Verdict

Drive worm presence from `controller.surf`, the eased blend the original Snow
Flow design already uses for pose, wake, contact and streaks. The worm sinks
5.5 m under the spine terrain height at surf 0 and breaches the sand as the
blend rises, so holding RMB summons it and releasing RMB dives it, with zero
pop-in and zero shader alpha work. A plain `isVisible` toggle on
`surfActive` would pop a 63 m opaque body in one frame, which reads worse
than the current spawn slab. Emergence through the terrain surface is the
transition the surf blend was built to carry.

## Evidence

Input chain, raw to eased:

- `src/core/input.js:21` declares `surf: false` (RMB held). Mousedown button 2
  sets it only while pointer locked (`src/core/input.js:68-71`); mouseup
  clears it anywhere (`src/core/input.js:73-75`); pointer unlock and window
  blur also clear it (`src/core/input.js:50-57`, `src/core/input.js:109-113`).
  Every exit path already funnels into one boolean, so the worm inherits
  correct behaviour on focus loss for free.
- `src/character/controller.js:120` copies `input.surf` into `surfActive`
  each update. `src/character/controller.js:123` eases `surf` toward 1 at
  rate 2.6 while held and toward 0 at rate 3.4 after release, via `expDamp`
  (`src/core/camera.js:234-236`). Timings from that curve: surf reaches 0.30
  at 0.14 s after press, 0.50 at 0.27 s, 0.80 at 0.62 s; after release it
  falls to 0.30 at 0.35 s and to 0.08 at 0.74 s.
- Physics mode flips at surf 0.5 (`src/character/controller.js:128`), gait
  stops at the same line (`src/character/controller.js:260`), lean and
  streaks scale with the blend (`src/character/controller.js:151`,
  `src/character/controller.js:155`). The blend is the single source of
  "how surfing are we", exactly the signal worm presence needs.

Wake gates, the pattern to mirror:

- `src/vfx/surfWake.js:281` lays wake samples only while
  `ch.surf > 0.06 && ch.speed > 1.6`; strength scales with the blend at
  `src/vfx/surfWake.js:335` (`ch.surf * clamp01((ch.speed - 2.2) / 9.0)`);
  the spray plume gates at surf 0.15 (`src/vfx/surfWake.js:451`); mesh
  visibility follows resolved amplitude at `src/vfx/surfWake.js:295`.
  Contact splits walk and surf splats at 0.02 and 0.98
  (`src/character/snowContact.js:77-78`). Every surf visual already fades
  through the blend plus a small threshold. The worm is the one surf visual
  ignoring it.

Worm today:

- Constructor hides the mesh (`src/worm/worm.js:39`), then `warmUp()` seeds
  and uploads (`src/worm/worm.js:259-261`) and `_upload()` sets
  `mesh.isVisible = true` unconditionally (`src/worm/worm.js:144`). That
  line is the spawn slab: surf starts at 0 (`src/character/controller.js:58`)
  and the worm shows anyway.
- `update()` tracks a head target 11 m ahead of facing at terrain height
  plus 1.05 m (`src/worm/worm.js:147-155`) every frame regardless of surf
  state (`src/worm/worm.js:201-232`). Head radius is 2.55 m at the mouth
  and 2.75 m at arc 1.2 m (`src/worm/wormGeometry.js:10-13`), so the head
  top rides 3.8 m above the sand and the belly already sits 1.7 m under it.
- The fragment shader writes alpha 1.0 (`src/shaders/worm.fragment.wgsl:99`)
  on an opaque material with a depth prepass and two shadow cascades
  (`src/worm/worm.js:46-48`, `src/worm/worm.js:81-93`). An alpha fade would
  need matching fades in the depth and prepass materials plus sorting care
  against wake and spray. Sinking the spine needs none of that: the depth
  and prepass vertex shaders read the same spine texture
  (`src/worm/worm.js:68-80`, `src/worm/worm.js:83-90`), so shadow and
  prepass sink with the body automatically.

## Exact proposed change (src/worm/worm.js only)

1. Presence curve in `update()`, computed once per frame from the controller:

   ```js
   const surf = Number.isFinite(ch.surf) ? ch.surf : 0;
   const x = Math.min(Math.max((surf - 0.02) / 0.78, 0), 1);
   this._presence = x * x * (3 - 2 * x); // smoothstep 0.02..0.80
   ```

   Full emergence lands at surf 0.80, 0.62 s after press. The head top
   breaks the sand at surf 0.30, 0.14 s after press, and submerges again
   0.35 s after release, so the visible worm exists only around the hold,
   honouring Anthony's order in perceived time.

2. Sink in `_writeSpine()`: after the undulation offsets
   (`src/worm/worm.js:189-191`), subtract a per-station sink with a head
   first stagger along arc:

   ```js
   const local = Math.min(Math.max(this._presence * 1.35 - 0.35 * (arc / WORM_LENGTH), 0), 1);
   y -= 5.5 * (1 - local);
   ```

   Sink 5.5 m buries the 3.8 m head top with 1.7 m spare for slope. Head
   breaches first, tail follows; on release the head dives first. Apply the
   same sink to the seeded spine in `seedSpine()`
   (`src/worm/worm.js:110-113`) so a reseed during warm-up stays buried.

3. Visibility gate in `_upload()`: replace line 144 with

   ```js
   this.mesh.isVisible = (this._presence ?? 0) > 0.017;
   ```

   Presence 0.017 corresponds to surf 0.08, where sink is still 5.41 m and
   the head top sits 1.6 m under the sand, so the toggle fires while fully
   buried in both directions. `warmUp()` then ends hidden at spawn because
   surf starts at 0, with no change needed in `src/main.js:188`. This
   mirrors the wake visibility pattern at `src/vfx/surfWake.js:295`.

4. History hygiene: when surf crosses below 0.08, clear `this._history`
   (`hist.length = 0`). The next emergence reseeds a straight trail behind
   facing through the existing path at `src/worm/worm.js:214-216`, so
   walking 30 m and turning around while the worm is gone produces a clean
   breach ahead, with the spine sweeping across the walked route avoided.
   Keep `update()` running while hidden; it is 96 stations of arithmetic
   and keeps `_time`, mouth and uniforms warm.

5. Leave `surfActive`, input handling, wake gates, head lead (11 m) and
   mouth drive (`src/worm/worm.js:229-230`) untouched. One file, one
   commit, as ordered.

Tap behaviour falls out of the numbers: a 100 ms RMB tap peaks surf near
0.23, under the 0.30 breach line, so the worm stirs under the sand and
never surfaces. Repeated taps accumulate blend and eventually breach,
which reads as the worm answering a sustained call.

## Top risk

A sunk spine still renders into shadow cascades and the prepass until surf
falls to 0.08 (0.74 s after release). Locally the terrain occludes it, yet
across a valley a body sunk 5.5 m under its own crest can clear a distant
valley floor and show as a dark band, and its shadow can land on a facing
slope. The 0.08 hide threshold plus 5.5 m sink keep the window short and
the body deep; if screenshots still catch a band, raise the hide line to
surf 0.15 (presence 0.074, sink 5.09 m, head top 1.28 m under sand, toggle
still buried) before touching anything else.

## Test

Player POV screenshots, each stage viewed before moving on:

1. Spawn, pointer locked, hands off: no worm, no worm shadow, overlay surf
   readout absent. Hold 10 s, still clean.
2. Hold RMB: screenshot at roughly 0.15 s (head crest breaking sand ahead),
   0.35 s (head and front third up, wake strength ramping with the same
   blend), 0.7 s (full body emerged, surf past 0.80). No single frame may
   show a whole-body appearance.
3. Release at speed: head under within about 0.4 s, body gone by 0.8 s,
   wake plume stops on its existing 0.15 gate, character run-out unchanged.
4. Tap RMB for 100 ms five times with pauses: worm never surfaces. Then
   hold: breach happens once, cleanly.
5. Release, walk 30 m, turn 180 degrees, hold RMB: worm breaches ahead of
   the new facing with a straight trailing body, spine sweep across the
   walked path absent.
6. Mid-surf, press Esc to drop pointer lock and separately alt-tab: worm
   dives on the input clear paths (`src/core/input.js:55`,
   `src/core/input.js:111`) with no stuck visible state on return.
7. Crest test for the top risk: surf along a ridge, release at the crest,
   screenshot the facing valley during the 0.74 s dive window; check for a
   dark band or stray shadow, apply the surf 0.15 hide line if present.
