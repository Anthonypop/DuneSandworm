# R9-008 Surf state: worm visibility tie-in

## Verdict

The surf-gated emergence now in the working tree has the right shape: buried
spine, head-first stagger, visibility flag as a cheap final gate. Two values
still fight the original Snow Flow surf state. First, `_emerge` runs its own
slower damp (1.5 in, 2.1 out) off the binary `surfActive`, so the worm lags
the wake, the groove, the figure pose and the surf physics, then lingers
about 2.0 s after RMB release. Second, the hidden early return freezes the
spine history, so a player who walks and turns while hidden hands the worm a
stale path on the next press. Fix both inside `src/worm/worm.js` only: read
`controller.surf` directly as the emergence envelope, and keep history
tracking while hidden. Anthony's rule holds throughout: surf only rises while
RMB is held, so the worm only ever breaches during a hold, and the release
dive is the eased tail of that same hold.

## Evidence

Original surf state, the single source every other system reads:

- `src/core/input.js:70` sets `input.surf = true` on RMB down (pointer locked
  only); `:74` clears it on RMB up; `:55` clears it on pointer-lock loss;
  `:111` clears it on window blur. Held state can never stick.
- `src/character/controller.js:120` copies it to `surfActive` each frame.
  `:123` eases `surf` toward 1 at rate 2.6 and toward 0 at rate 3.4 via
  `expDamp` (`src/core/camera.js:234`). Entry reaches 0.5 at 0.27 s and 0.9
  at 0.89 s. Exit falls to 0.5 at 0.20 s, 0.06 at 0.83 s, 0.015 at 1.24 s.
- `src/character/controller.js:128` starts surf physics at `surf > 0.5`.
- Wake gates read the eased blend, with thresholds only as cheap guards:
  `src/vfx/surfWake.js:281` active at `surf > 0.06 && speed > 1.6` (0.06
  arrives 0.024 s after press), `:335` strength scales with `surf` itself,
  `:451` plume at `surf >= 0.15`. `src/character/snowContact.js:77` runs the
  surf groove at `surf > 0.02` and scales brush depth by `surf` at `:213`.
  Figure pose, lean and streaks likewise consume `surf` as a continuous
  envelope (`controller.js:151`, `:155`). No system re-damps the binary.

Current worm tie-in (working tree, read during this review):

- `src/worm/worm.js:43` adds `_emerge`; `:226-229` damps it toward
  `surfActive ? 1 : 0` at 1.5 in / 2.1 out. Entry reaches 0.5 at 0.46 s,
  0.74 at 0.90 s, 0.9 at 1.54 s. The head station fully rises at
  `_emerge >= 0.74` (`:199`, `eRaw = _emerge * 1.35 - t * 0.35`), so full
  head height lands at 0.90 s, well after surf physics starts at 0.27 s and
  the wake is already throwing. Exit keeps `_emerge > 0.015` for 2.0 s after
  release, over a second past the point where `surf` itself is gone.
- The sink geometry is sound. `:192-201` recomputes each station height from
  `terrain.heightAt(x, z)`, sets the riding top (`topAbove` 1.15 m at head
  easing to 0.04 m at tail), then subtracts `(1 - e) * (rad + 2.4)`. Buried
  head top sits 1.25 m under local sand; the 0.16 m undulation at `:210`
  still leaves over 1 m clearance on any slope. Because beauty, shadow depth
  and prepass all skin from the same spine texture (`src/shaders/lib/worm.wgsl:19-34`),
  the buried worm casts no ghost shadow and writes no prepass depth. The
  `isVisible` gate at `:145` (`_emerge > 0.015`) is then pure cost saving.
- `seedSpine` at `:114` seeds underground, and `warmUp` at `:289-299` ends
  with `_emerge = 0` and `isVisible = false`. Spawn slab is closed.
- `:230-234` returns early while hidden, before the history update at
  `:238-253`. History only advances during a surf. Walk 30 m, turn 180
  degrees, press RMB: `hist[0]` is the old head target, the new head target
  sits across the player, and `_writeSpine` lays the 63 m body
  (`src/worm/wormGeometry.js:6`) through that kink during the breach. The
  wake solves the same problem with an age reset (`surfWake.js:310-314`,
  spine older than 0.25 s restarts). The worm has no equivalent guard; the
  400 m teleport reseed at `:244` never fires at walking distances.

## Exact proposed change

File: `src/worm/worm.js` only. Two edits.

Edit 1, replace the private damp at `:226-229` with a direct read of the
eased blend:

```js
const s = Number.isFinite(ch.surf) ? ch.surf : 0;
this._emerge = Math.min(Math.max(s, 0), 1);
```

Resulting timing with the existing stagger and sink values unchanged: head
top breaks the sand when eased `e > 0.77`, i.e. `surf > 0.49`, at 0.26 s
after press, the same moment surf physics engages at `surf > 0.5`. Head
reaches full height at `surf >= 0.74`, 0.52 s. Tail `eRaw` reaches 0.87 at
`surf = 0.9` (0.89 s) and 0.97 at `surf = 0.98` (1.50 s), a head-first
breach wave trailing the wake instead of trailing the whole run. On release
the head top re-buries by `surf = 0.25`, 0.41 s after RMB up; the
`isVisible` flag drops at `surf <= 0.015`, 1.24 s, with the geometry already
underground for most of that tail. One envelope drives physics, pose, wake,
groove and worm, so they can never disagree about which frame surf is in.

Edit 2, move the hidden early return from `:230-234` to just before
`if (this._writeSpine()) this._upload();` at `:255`, keeping its condition
and body identical:

```js
if (this._emerge <= 0.015 && !ch.surfActive) {
  this.mesh.isVisible = false;
  this.sync();
  return;
}
```

History, head target and `_head` then track every frame while hidden; only
the 96-station spine write and texture upload stay gated. First press after
any amount of walking breaches along the path the player actually faces,
with the body already trailing behind. Cost while hidden is one head-target
height sample plus an array unshift every 0.45 m of head travel (`:245-247`),
capped at 220 entries.

Deliberate non-changes: no speed gate on the worm (the wake keeps its
`speed > 1.6` guard at `surfWake.js:281`; the worm breaches during the
standstill acceleration and reads as the cause of the run). No alpha fade:
the fragment shader stays opaque, emergence is geometric, matching the
wake's amplitude-based entry. Stagger `1.35 / 0.35`, sink `rad + 2.4`,
visibility threshold `0.015` all stay as landed.

## Top risk

History tracking while hidden means `hist` grows along walking paths, and a
press after a long walk lays the body along the walked route, which can bend
around a dune crest the player skirted. The per-station terrain height at
`:192` keeps every station correctly buried or riding on that route, so the
failure mode is aesthetic (body following a bent walking line for the first
seconds) with zero pop-in and zero clipping. The current frozen-history
version risks the worse outcome: body sweeping across the player and camera
on breach. A middle option exists if the bent route reads badly in testing:
clear `hist` on the rising edge of `surfActive` when `_emerge <= 0.015`,
which reseeds a straight 40-point trail behind facing at `:240-241`. Try
tracking first; it preserves continuity across short release and re-press
cycles, where a reset would visibly re-lay the tail.

## Test

1. Spawn, no input, 10 s, orbit camera: no worm, no worm shadow, overlay
   surf readout absent. Screenshot from spawn POV and from above.
2. Hold RMB from standstill, capture at 0.3 s, 0.6 s, 1.0 s, 2.0 s: head
   breaking sand near 0.26 s, full head near 0.52 s, tail surfacing last,
   wake and groove already present under the body. No single-frame
   appearance at any capture.
3. Release RMB at speed, capture at 0.2 s, 0.5 s, 1.3 s: head diving by
   0.41 s, fully buried and shadow-free by 1.3 s, player gliding on with
   stepping resumed.
4. Walk 30 m, turn 180 degrees, hold RMB: breach ahead of facing, body
   trailing behind, zero sweep across camera. Repeat with a 90 degree turn
   mid-walk.
5. Tap RMB for 0.15 s and release: partial breach, smooth re-dive, no
   stuck visibility. Press again within 0.5 s: emergence resumes from the
   current depth with no jump.
6. Hold RMB up a steep dune face and down the far side: buried stations
   stay buried on the crest, riding stations keep `topAbove` clearance,
   camera stays outside the tube through the whole breach.
