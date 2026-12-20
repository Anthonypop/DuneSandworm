# r9-010 surf-state: worm visibility tied to the surf blend

## Verdict

Keep the emergence design already landing in `src/worm/worm.js`: a dedicated
`_emerge` value eases toward the RMB state and sinks each spine station under
the sand until its turn in a head-first wave. Three value changes make it obey
Anthony's order cleanly: faster sink on release, a higher invisible cutoff,
and a history reseed on the rising edge of RMB. Driving visibility straight
off the `surfActive` boolean would pop a 63 m body in and out in one frame.
Driving it off speed would hide the worm during the momentum run-out and
resurrect it on the next slope. The eased emergence value avoids both.

## Evidence

- Input: `input.surf` is RMB held, default false (`src/core/input.js:21`).
  Mousedown sets it only while pointer locked (`src/core/input.js:68-71`),
  mouseup clears it anywhere (`src/core/input.js:73-75`), and pointer-lock
  loss plus window blur both clear it (`src/core/input.js:50-58`,
  `src/core/input.js:108-112`). Alt-tab therefore sinks the worm safely.
- Controller: `surfActive` copies `input.surf` each frame and `surf` eases
  toward 1 or 0 via `expDamp` at rate 2.6 in, 3.4 out
  (`src/character/controller.js:120-123`). Surf physics starts at
  `surf > 0.5`, reached 0.27 s after the press
  (`src/character/controller.js:128`). On release `surf` falls to 0.1 in
  0.68 s and to 0.02 in 1.15 s. `expDamp` itself is a framerate-independent
  exponential approach (`src/core/camera.js:234-236`).
- Wake gates, the pattern to match: the wake spine lays samples while
  `surf > 0.06 && speed > 1.6` (`src/vfx/surfWake.js:281`), sample strength
  scales with `surf` so the groove fades with the blend
  (`src/vfx/surfWake.js:335`), and the plume stops below `surf < 0.15`
  (`src/vfx/surfWake.js:451`). The contact groove runs while `surf > 0.02`
  (`src/character/snowContact.js:77`). Every surf visual keys off the eased
  blend with a small threshold, and the worm should read as one more member
  of that family.
- Worm today: `_emerge` starts at 0 (`src/worm/worm.js:43`), eases toward
  `surfActive ? 1 : 0` at rate 1.5 in, 2.1 out (`src/worm/worm.js:224-228`),
  and `_upload` sets `mesh.isVisible = this._emerge > 0.015`
  (`src/worm/worm.js:145`). Warm-up forces `_emerge = 1` for pipeline compile
  behind the loading screen, then restores 0 and hides the mesh
  (`src/worm/worm.js:289-298`). Spawn therefore shows no worm. Good.
- Per-station wave: `eRaw = clamp(_emerge * 1.35 - t * 0.35, 0, 1)`,
  smoothstepped, sinking the station by `(1 - e) * (rad + 2.4)` metres
  (`src/worm/worm.js:194-196`). Head top sits 1.15 m over the sand at full
  emergence, so the head breaches when the sink drops under 1.15 m, around
  `_emerge = 0.49`. At rate 1.5 that is 0.45 s after the press, while
  controller `surf` already reads 0.69 and thrust has been running since
  0.27 s. The worm arrives late to its own summon.
- Release linger: at out-rate 2.1, `_emerge` needs 2.0 s to fall from 1 to
  the 0.015 visibility cutoff. The wake groove stops at 0.83 s after release
  and the plume at 0.56 s, so the worm keeps sinking in plain view for over
  a second after every other surf visual has finished. That reads as the
  worm ignoring the released button.
- Tail burial: at `_emerge = 1` the tail station gets `eRaw = 0.65`,
  smoothstep 0.71, leaving roughly 0.83 m of sink on a tail whose top target
  is 0.04 m over the sand (`src/worm/worm.js:190-196`). The rear third stays
  buried forever, so the visible animal is only the front 25 m or so.
- Stale history: the early return at `src/worm/worm.js:229-233` freezes the
  spine history while hidden. Walk 80 m, press RMB, and the head target jumps
  to 13 m ahead of the new position (`src/worm/worm.js:148-155`) while the
  history still trails through the old location. The reseed guard only fires
  past 400 m (`src/worm/worm.js:244`). Between those bounds the emerging body
  sweeps across ground the player left minutes ago.
- Shared spine: beauty, shadow depth and prepass all place vertices through
  the same `snowWorm` include reading the same spine texture
  (`src/shaders/lib/worm.wgsl:1-3`, `src/shaders/worm.vertex.wgsl:1`,
  `src/shaders/wormDepth.vertex.wgsl:1`,
  `src/shaders/wormPrepass.vertex.wgsl:1`). Sinking the spine therefore hides
  the worm from shadow and prepass too, even if a render-target list ignores
  `isVisible`. The sink is the real gate; `isVisible` only saves the draw.

## Exact proposed change

All edits inside `src/worm/worm.js`, values only, no new systems:

1. Emergence rates (`src/worm/worm.js:225`): in-rate 1.5 to 2.0, out-rate
   2.1 to 3.4. Head breaches at 0.34 s, just after thrust starts at 0.27 s,
   and reaches full height at 0.67 s. Release matches the controller blend
   rate, so worm, groove and plume finish together.
2. Visibility cutoff (`src/worm/worm.js:145` and `:229`): 0.015 to 0.04.
   At `_emerge = 0.04` the head sink is still about 4.9 m of its 4.95 m
   range, fully under the sand, so the cutoff frame shows nothing changing.
   Time from release to hidden: 0.95 s.
3. Wave shape (`src/worm/worm.js:194`): `1.35 - t * 0.35` to
   `1.25 - t * 0.25`. Tail reaches `eRaw = 1.0` at full emergence and the
   whole 63 m body rides visible; head full height moves to
   `_emerge = 0.80`, reached at 0.80 s with the new in-rate.
4. Rising-edge reseed: track the previous `surfActive`; when it flips false
   to true while `_emerge <= 0.04`, set `this._history.length = 0` before
   the head-target block (`src/worm/worm.js:234-235`). The existing empty
   history branch then seeds 40 points trailing behind current facing
   (`src/worm/worm.js:239-241`), so the body emerges along the player's
   current heading wherever they walked to.

Keep untouched: the `rad + 2.4` sink depth, the smoothstep, the warm-up
force-and-restore, and every wake gate. Holding RMB from a standstill still
summons the worm, since `surf` rises regardless of speed and thrust follows
at `surf > 0.5`; that matches the order as spoken.

## Top risk

The stale-history sweep in item 4 is the one visible failure left in this
design: a long walk followed by an RMB press stretches the emerging body
across old ground, and the 400 m guard will rarely save it in normal play.
Second risk: shadow and prepass render lists may ignore `isVisible`, which
the spine sink already covers, provided the sink depth stays over the head
radius plus the 1.15 m top offset on steep dune faces. Current margin is
2.4 m; keep it.

## Test

Spawn and wait 5 s: no worm, no shadow blob, overlay `surf` absent. Hold RMB
from standstill: head breaches near 0.34 s, full body riding by about 1 s,
wake groove and plume running. Release at speed: worm fully under within
about 1 s while the character glides out. Walk 80 m in a new direction, hold
RMB: body emerges trailing the current heading with no sweep across the old
path. Alt-tab mid-surf: worm sinks and stays hidden on return. Repeat press
and release at 2 Hz for 10 s: emergence reverses smoothly each time with no
pop, no NaN warning in console.
