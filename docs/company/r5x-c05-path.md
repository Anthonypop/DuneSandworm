# C5 Path Following: worm spine history reuse plan

Dept C, Worm Division. Read only study plus this note. No code changed.
Sources: pristine `~/workspace/snowflow-reference/src/vfx/surfWake.js`
(764 lines), current `src/vfx/surfWake.js`, current `src/worm/worm.js`.
Line numbers below cite those files as read on Dec 20, 2026.

## Verdict first

The worm already reuses the wake spine trick, by reimplementation.
`worm.js` lines 16 to 19 say so in its own header. The reuse is sound
and it should stay. The open question is only whether the two copies
should merge into one shared class. Recommendation: keep two copies
through the next screenshot gate, then extract one small shared core
if the gate passes. Merging before the gate risks the green base for
a tidy-up with zero player-visible gain.

## 1. How the pristine wake spine works

One system, one spine. The header (pristine lines 1 to 27) states the
reason: wave mesh, plume and bow share one spine, so spray can never
drift out of register with the wall in a turn.

Mechanics, in order:

1. Constants (lines 42 to 57). `SPINE_MAX` 96 samples, `SPINE_STEP`
   0.30 m of travel between committed samples, `LIFE` 0.88 s,
   `BOW_LEAD` 0.55 m ahead of the player. Capacity covers 28.5 m,
   past anything `LIFE` times top speed can draw.
2. Ring storage (lines 104 to 125). Parallel `Float32Array` channels:
   x, y, z, right vector rx and rz, odometer at lay time, clock at
   lay time, strength, signed carve. All preallocated. Zero per-frame
   allocation.
3. Odometer (update, lines 268 to 298). `moved` is horizontal speed
   times dt, added to `_odo` every frame, active or idle. Active
   means surf above 0.06 and speed above 1.6. Below that, no samples
   lay, which prevents a knot of overlapping wall at a stop.
4. Live head plus commit (`_writeHead`, lines 322 to 362). The head
   sample rewrites every frame at the bow point, position plus facing
   times `BOW_LEAD`, with y from `terrain.heightAt`. Once the bow has
   travelled a full `SPINE_STEP` from the previous committed sample,
   the head freezes where it is and a fresh live sample takes over,
   seeded from the frozen one. The spine is a record of the path
   taken. It never resamples that path.
5. Restart guard (`_maybeRestart`, lines 311 to 319). On becoming
   active again after a gap over 0.25 s, count resets to zero. A new
   run starts a new spine. Reconnecting across a stop and turn would
   sweep a wall backwards through the field.
6. Retirement by time (`_retire`, lines 364 to 372). Samples older
   than `LIFE` drop from the tail. Length is `LIFE` times speed, so
   slow carves leave short wakes with no second constant.
7. Resolve newest first (`_resolve`, lines 387 to 440). Each column
   reads distance behind the bow from the odometer, age fraction from
   the clock, and captured strength and carve from lay time. Amplitude
   per side and curl resolve on the CPU and ship in a 96 by 3 data
   texture. The vertex shader places a static lattice from that
   texture, so wake length never changes buffer size or upload cost.
8. Fractional sampling for the plume (`_plume`, lines 452 onward).
   Emitters pick a fractional column index and lerp position, right
   vector, amplitude and distance between the two neighbour samples.
   Whole-column picks would clump grains on points 0.30 m apart.

Load-bearing ideas to keep in any reuse: commit by travelled
distance, live head rewritten per frame, odometer as the lookup key,
state captured at lay time, fractional interpolation between samples,
preallocated parallel arrays, restart instead of reconnect.

## 2. How the worm spine already reuses it

`src/worm/worm.js` copies the pattern with worm-scale numbers:

| Aspect | Pristine wake | Current Dune wake | Worm history |
|---|---|---|---|
| Step | 0.30 m | 0.55 m | 0.60 m (`HIST_STEP`, line 87) |
| Capacity | 96, covers 28.5 m | 160, covers about 88 m | 192, covers 115 m (line 86) |
| Lead point | bow 0.55 m ahead | bow 2.2 m ahead | rider position itself |
| Channels | x, y, z, right, odo, clock, strength, carve | same | x, z, odo only (lines 189 to 191) |
| Retirement | by age, `LIFE` 0.88 s | by age, `LIFE` 3.0 s | none; ring wrap only |
| Restart | gap over 0.25 s clears | gap over 0.4 s clears | jump over 10 m reseeds (line 90) |
| Seed | empty, grows | empty, grows | straight line behind rider (lines 482 to 500) |
| Consumer | data texture columns, plume | same | ring stations sampled by distance (lines 528 to 537) |

Shared behaviour, point for point:

- Live head rewritten each frame, committed after one full step from
  the previous sample, fresh head seeded from the committed one
  (`_advanceHistory`, lines 445 to 479, mirrors `_writeHead`).
- Lookup by odometer distance behind the rider, linear lerp between
  the two bracketing samples (`_sampleHistory`, lines 557 to 583,
  mirrors the plume fractional sampling).
- Past the oldest sample, extend straight back along facing
  (lines 578 to 582). The wake never needs this because age retires
  its tail first. The worm needs it at spawn and after a reseed.
- Ahead of the rider there is no history to follow, so stations
  integrate forward from facing with a carve bend
  (`_buildSpine`, lines 505 to 539). History covers the 48 m tail.
  The 15 m head is prediction. The rider ring is the seam.
- Y comes from terrain plus lift profile at sample time
  (`_spineY`, lines 541 to 554), so the history stores only x and z.
  The wake stores y because its shader has no terrain query.

Differences that are correct and must survive any merge:

1. No age retirement for the worm. The tail is a body with fixed
   length 48 m. It must exist at a standstill. Wake walls collapse.
2. Straight seed for the worm. A body cannot grow in over the first
   48 m of travel. The wake can, and does.
3. Teleport reseed for the worm versus gap restart for the wake.
   Restart key R and respawn move the rider instantly. The 10 m
   guard catches that in one frame. The wake guard is time based
   because its failure case is stop, turn, go.
4. Odometer source. Wake integrates velocity times dt. Worm sums
   position delta per frame (lines 452 to 458). Position delta also
   counts any controller snap or clamp correction. That is arguably
   truer to the drawn path. Keep it, and note it in the merge.

## 3. Known weaknesses in the current worm copy

1. Corner cutting by construction. Commit triggers on chord distance
   from the previous sample, while the odometer grows by travelled
   distance. In a hard carve the chord is shorter than the arc, so
   samples pack tighter along the curve and a station at distance s
   sits slightly further around the bend than s metres of arc. At
   0.60 m steps this stays small. It grows if step size ever rises.
   The pristine wake has the same property at 0.30 m steps.
2. Linear scan per station. `_sampleHistory` walks from the head for
   every tail station, every frame. About 38 tail stations scanning
   up to about 80 samples each is roughly 3,000 iterations. Cheap
   today. A cursor carried across stations in distance order cuts it
   to one walk. Worth doing only inside the extraction below.
3. Slow creep. The wake gates sample laying on speed. The worm lays
   at any speed, so a near stop commits samples 0.60 m apart over
   many seconds and the tail holds still correctly. Live head
   rewrite handles the standstill. No knot forms because the tube
   has fixed station distances. No change needed.
4. Reverse travel. History records where the rider went, regardless
   of facing. If the controller ever allows true reverse, the tail
   would fold through the head path. Current movement is forward
   riding with brake, so this stays theoretical. Flag for Employee 11
   if reverse is ever added.
5. Neck seam. Head stations bend with smoothed carve, tail stations
   follow recorded path. In a fast carve change the two can disagree
   at the rider ring for a few frames. Undulation amplitude is zero
   at the rider station, which hides most of it. Screenshot gate
   item below covers this.

## 4. Reuse plan

Phase 0, now. Change nothing. The duplication is two small rings with
different lifetimes, leads and seeds. Forcing one class today couples
Employee 7 and Employee 13 files during a debug round. Run the
screenshot gate first: straight ride, hard carve left, hard carve
right, stop then go, breach and land, restart key. Pass marks: tail
tracks the trench centre, no visible neck kink at the rider, tail
full length at spawn, no wall or body sweeping across the field after
restart.

Phase 1, after the gate, only with CEO sign-off. Extract the shared
core into one new module, proposed `src/core/pathHistory.js`, owned
by CEO for the extraction, then Employee 7. Scope stays narrow:

```js
class PathHistory {
    constructor(capacity, step)        // preallocates x, z, odo
    seedStraight(x, z, facing, back)   // worm spawn and reseed
    clear()                            // wake restart
    advance(x, z, moved)               // live head, commit, returns
                                       // committed index or -1
    sample(s, out)                     // point s metres behind head,
                                       // lerp into out.x, out.z
    get head() / get count() / get odo()
    indexAt(j)                         // j-th newest ring index
}
```

Design rules for the extraction:

- Extra channels stay with the owners. Wake keeps y, right, clock,
  strength and carve in its own arrays, written when `advance`
  reports a commit or rewrites the head. Worm needs no extra channel.
- Retirement stays with the owners. Wake drops by age through a
  `dropOldest()` call. Worm never drops.
- Lead point stays with the owners. Wake passes the bow point in.
  Worm passes the rider point in.
- Odometer stays an input. Wake passes velocity times dt. Worm
  passes position delta. The class only accumulates.
- `sample` takes a caller-owned scratch object. Zero allocation,
  matching both current modules.
- Add the station cursor inside `sample` only if a profile shows the
  scan. Measure first. The scan is about 3,000 simple iterations.
- Step and capacity stay constructor arguments. Wake keeps 0.55 m
  and 160. Worm keeps 0.60 m and 192. One class, two tunings.

Phase 2, optional and separate. If a third consumer appears, for
example trench stamps in deformation or a dust trail, it reads the
same `PathHistory` the worm uses, with its own step. One recorded
path feeding body, trench and dust keeps all three in register, the
same argument the pristine header makes for wave, plume and bow.
Do not build this ahead of a named consumer.

Explicitly out of scope: merging wake and worm into one spine
instance. Their lead points differ by 2.2 m, their retirement rules
differ, and the wake clears on a stop gap while the body must
persist. One class, two instances. Never one instance.

## 5. Acceptance tests for Phase 1

1. Node unit check on `pathHistory.js` alone: seed, advance straight,
   advance in a circle, sample at 0, step, and past the oldest
   sample. Assert positions within 0.01 m of hand computed values.
2. `node --check` on every touched file. Build passes.
3. Screenshot gate rerun, same six shots as Phase 0, compared side by
   side. Tail in trench, neck seam clean, spawn tail full length.
4. Allocation check by reading the diff: no new objects, arrays or
   closures inside `advance` or `sample`.
5. Frame order unchanged in `main.js`: worm update at line 358, wake
   update at line 392, both after controller integration, wake before
   spray upload. The extraction must not move either call.

## 6. Requests to CEO

- Approve Phase 0 gate shots, or fold them into the next scheduled
  gate set.
- Decide Phase 1 timing. C5 recommendation: after the sand palette
  step lands and the scene gate is green, as a pure refactor with the
  tests above.
- Confirm file ownership for `src/core/pathHistory.js` if Phase 1
  goes ahead. Proposal: CEO creates it, Employee 7 owns it after,
  Employee 13 reviews the wake side.
