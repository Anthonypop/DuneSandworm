# R9-002 Surf state: worm visibility tied to RMB surf

## Verdict

Gate the worm on the eased surf state, with a geometric sink under the sand
doing the visual work and `isVisible` as the hard gate underneath it. A surf
gated `_emerge` already landed in the working tree during this review
(`src/worm/worm.js:44`, `215-255`, `289-299`); the shape is right and it fixes
the spawn slab. Two changes remain before the single commit: keep the spine
history tracking while hidden, and retune the emergence rates toward the
controller rates. Details below.

## Evidence: original Snow Flow surf state

- `src/core/input.js:21` declares `surf: false` (RMB held). Pointer lock frees
  the right button (`input.js:5`). `mousedown` button 2 sets it true only while
  locked (`input.js:68-71`); `mouseup` clears it (`input.js:73-75`); pointer
  lock loss clears it (`input.js:52-56`); window blur clears it
  (`input.js:109-113`). Every exit path already drops the flag, so a surf gate
  inherits clean release behaviour for free.
- `src/character/controller.js:120` copies `input.surf` into
  `this.surfActive` each frame. `controller.js:123` eases `this.surf` toward
  1 or 0 with `expDamp` at rate 2.6 rising and 3.4 falling. Rising, `surf`
  crosses 0.06 at 24 ms, 0.5 at 267 ms, 0.9 at 886 ms. Falling, it crosses
  0.5 at 204 ms and 0.06 at 828 ms.
- Physics switches at `surf > 0.5` (`controller.js:128`), gait stepping stops
  at `surf <= 0.5` (`controller.js:260`), speed streaks scale with `surf`
  (`controller.js:155`). The figure pose reads `ch.surf` directly
  (`src/character/figure.js:236`, `365`, `518`).
- Wake gates: active when `ch.surf > 0.06 && ch.speed > 1.6`
  (`src/vfx/surfWake.js:281`); sample strength is
  `ch.surf * clamp01((ch.speed - 2.2) / 9.0)` (`surfWake.js:335`); the mesh
  shows when enabled, count at least 2, and max amplitude above 0.01
  (`surfWake.js:294`). A gap over 0.25 s restarts the wake spine so a new run
  never reconnects across old ground (`surfWake.js:317-322`).
- Contact crossfades on the same value: surf contact above 0.02, walk contact
  below 0.98 (`src/character/snowContact.js:77-78`).
- Frame order supports the gate: `character.update` runs before
  `wake.update` and `worm.update` (`src/main.js:230`, `262-263`), so the worm
  reads this frame surf state, matching the wake.

## Evidence: worm before and after the landed gate

Before the gate, `_upload` set `mesh.isVisible = true` unconditionally and
`update` ran the full spine every frame with the head target 11 m ahead of
facing, so the worm rode at spawn with zero RMB input. That is the floating
slab from the gate failure.

Current tree (`src/worm/worm.js`):

- `_emerge` starts at 0 (`worm.js:44`), mesh starts invisible (`worm.js:39`).
- `update` eases `_emerge` toward `ch.surfActive ? 1 : 0` at rate 1.5 rising
  and 2.1 falling (`worm.js:226-229`). It keys off the boolean `surfActive`,
  giving the worm its own slower clock beside the controller clock.
- Hidden early return: `_emerge <= 0.015` with RMB released sets invisible and
  returns before any history work (`worm.js:230-234`).
- Emergence wave in `_writeSpine`: per station
  `eRaw = clamp(_emerge * 1.35 - t * 0.35, 0, 1)`, smoothstepped, then
  `y -= (1 - e) * (rad + 2.4)` (`worm.js:196-198`). Head radius 2.55 gives a
  4.95 m sink; head top sits 1.15 m above sand at full emergence
  (`worm.js:193-195`), so the buried head top rests about 3.8 m under sand.
  Head breaches first, tail last. Sink lives in the spine texture, so beauty,
  shadow depth, and prepass vertex shaders all inherit it through the shared
  `wormSkinPoint` (`src/shaders/lib/worm.wgsl:18-32`). Shadow and prepass
  casters are the same mesh in render lists (`src/render/shadows.js:153-160`,
  `src/render/depthPass.js:111-115`); the sink covers those passes even where
  `isVisible` handling in a render target would differ.
- `_upload` sets `isVisible = _emerge > 0.015` (`worm.js:145`).
- `warmUp` forces `_emerge = 1` for pipeline compile behind the loading
  screen, then restores 0 and invisible (`worm.js:289-299`). First RMB press
  pays zero shader compile cost. Keep this.
- Timing at current rates: visible flag at 10 ms, head top crosses sand near
  `_emerge` 0.48 at about 0.44 s, head fully emerged at `_emerge` 0.74 near
  0.90 s. Release: head top submerges near 0.35 s, invisible at 0.015 near
  2.0 s. The wake wakes at 24 ms and surf physics starts at 267 ms, so the
  worm currently arrives late to its own ride.

## Exact proposed change

Two edits inside `src/worm/worm.js`, values included.

1. Track history while hidden. Move the hidden early return
   (`worm.js:230-234`) to after the history update block (after
   `worm.js:252`, before the `_mouth` ease), and guard only the spine write:
   when `_emerge <= 0.015 && !ch.surfActive`, set `isVisible = false`, call
   `sync()`, return. History keeps following the head target 13 m ahead of
   facing (`worm.js:148-156`) while walking, so the body path always lies
   along ground the player actually crossed. Cost per hidden frame: one
   `heightAt`, one array unshift capped at 220 entries. The wake pays the
   same problem with a 0.25 s restart (`surfWake.js:317-322`); continuous
   tracking is cheaper here because the head target already follows the
   character every frame.
2. Retune rates to sit between wake response and creature weight:
   rising 1.5 to 2.2, falling 2.1 to 2.8 (`worm.js:227`). New timing: head
   top crosses sand near 0.30 s, just after surf physics engages at 267 ms;
   head fully emerged near 0.61 s; tail effectively full near 2.1 s. Release:
   head submerges near 0.26 s, invisible near 1.5 s. Anthony order reads
   "only appears when holding right-click", so the dive stays prompt while
   the sink still reads as a dive.

Keep as landed: `_emerge` keyed to `surfActive` (a dedicated clock lets the
worm lag the board slightly, which reads as mass), the 0.015 visibility
threshold, the `1.35 / 0.35` head-first wave, sink depth `rad + 2.4`, no speed
gate (RMB alone summons the worm, matching the order; the wake keeps its own
speed gate for displaced sand), and the `warmUp` compile trick.

One small guard worth adding in the same commit: `seedSpine` writes an unsunk
spine (`worm.js:95-128`). The NaN recovery path in `_upload` (`worm.js:138`)
and the 400 m teleport reset (`worm.js:244`) can therefore show one unsunk
frame when `_emerge > 0.015`. After either call, run `_writeSpine()` before
`_upload()` when history exists, or accept the single frame as a known
glitch. Recommendation: accept for this commit, log it, fix only if a tester
ever sees it.

## Top risk

Stale history sweep on re-entry, live in the current tree until edit 1 lands.
Walk 30 m, turn around, hold RMB: history still holds the old head path, the
400 m reset (`worm.js:244`) stays silent, and `_writeSpine` interpolates the
body along the chord between old and new head points while it breaches. The
worm surfaces across ground the player never surfed, possibly through the
camera. Edit 1 removes the whole class. Secondary risk: emergence timing
feels like lag if rates stay at 1.5, since thrust and wake respond inside
300 ms while the head needs 0.9 s.

## Test

1. Spawn, touch nothing: no worm, no worm shadow, 10 s idle. Screenshot.
2. Hold RMB standing still: head breaches near 0.3 s, full body by about
   2 s, wake and spray join once speed passes their gates.
3. Release RMB at full speed: head dives inside 0.3 s, mesh gone by 1.5 s,
   character run-out continues on sand.
4. Walk 30 m, turn 180 degrees, hold RMB: body breaches along the new facing
   line, zero sweep across the old position, camera stays outside the body.
5. Hold RMB, press Esc to drop pointer lock: worm dives and stays down.
6. Rapid RMB taps at 2 Hz for 5 s: emergence oscillates smoothly, zero
   full-size pop frames, frame time flat.
7. Overlay check: `surf` value and worm visibility agree frame by frame;
   first RMB press after load shows zero compile hitch.
