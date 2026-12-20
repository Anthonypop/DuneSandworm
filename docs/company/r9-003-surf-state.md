# r9-003 surf-state: worm visibility tie-in

## Verdict

The original Snow Flow design already carries one eased surf blend, and every
surf-driven system reads that single value. The worm should read the same
value. The current worm code adds a second, slower integrator keyed to the
raw button, so the worm breaches late, dives late, and lingers roughly two
seconds after release. Replace the second integrator with a direct mapping
from `controller.surf`, keep the existing underground sink wave for the
breach, and clear the spine history on a cold press. One file changes:
`src/worm/worm.js`. Spawn stays clean because the blend starts at zero.

## Evidence

Input and blend, the original chain:

- `src/core/input.js:21` declares `surf: false` for RMB held. Line 70 sets it
  on button 2 down, line 74 clears it on button 2 up, line 55 clears it on
  pointer lock loss, line 111 clears it on window blur. A stuck surf state
  has four separate exits.
- `src/character/controller.js:58-59` starts `surf = 0`, `surfActive = false`.
  Line 120 copies `input.surf` into `surfActive` each update. Line 123 eases
  the blend with `expDamp` at rate 2.6 entering and 3.4 leaving.
- Timing from that ease: `surf` crosses 0.06 at 0.024 s, 0.5 at 0.27 s, 0.75
  at 0.53 s, 0.9 at 0.89 s. On release it falls to 0.5 at 0.20 s and to 0.02
  at 1.15 s.
- Line 128 switches physics to `_surfStep` once `surf > 0.5`. Line 155 scales
  speed streaks by `surf`. The figure pose, feet, and arms all blend on the
  same value in `src/character/figure.js`.

Wake gates, the pattern to copy:

- `src/vfx/surfWake.js:281` lays new wake samples while
  `ch.surf > 0.06 && ch.speed > 1.6`. Line 294 keeps the mesh visible while
  any laid sample still has amplitude above 0.01, so the wake retires on its
  own decay after release. Line 335 captures strength per sample as
  `ch.surf * clamp01((ch.speed - 2.2) / 9.0)`.
- `src/character/snowContact.js:77` stamps the surf groove while
  `ch.surf > 0.02`, and line 78 stamps walk marks while `ch.surf < 0.98`.
  Both run during the crossfade, weighted by the blend.
- Lesson: gates sit at small blend thresholds (0.02, 0.06), visibility follows
  residual amplitude, and nothing keys off the raw button except the
  controller itself.

Current worm state, read line by line at time of writing:

- `src/worm/worm.js:39` starts the mesh invisible, line 43 starts
  `_emerge = 0`. Line 145 sets `mesh.isVisible = this._emerge > 0.015` on
  upload. Line 229 hides the mesh and returns early while fully dived.
- Lines 224-228 run the second integrator: target from `ch.surfActive`,
  rate 1.5 rising and 2.1 falling. Head station reaches full emergence at
  `_emerge` 0.74, which takes 0.90 s. The station under the rider, near arc
  13 m, reaches full emergence near `_emerge` 0.59, which takes 0.60 s.
  Surf physics starts at 0.27 s, so the rider surfs over a still buried back
  for roughly a third of a second, with wake and pose already committed.
- On release, `_emerge` needs 2.0 s to fall to the 0.015 visibility cutoff.
  The worm stays on screen about two seconds after the button lifts, while
  the blend, groove, and streaks all finish near 1.15 s. That breaks
  Anthony's order in spirit: visible worm should track the held button.
- Lines 186-198 already solve pop-in well. Each station sinks by
  `(1 - e) * (rad + 2.4)` metres with a head-first wave
  `eRaw = clamp(_emerge * 1.35 - t * 0.35)`, smoothstepped. The ground plane
  intersection masks the breach. Line 114 seeds the spine underground, and
  `warmUp` at lines 289-299 compiles pipelines then restores hidden state.
- The early return at line 229 freezes `_history` while hidden. On the next
  press, lines 246-257 stretch the spine from the old dive site toward the
  new head target 13 m ahead of facing (lines 148-156). After a long walk
  the body sweeps across ground the player never surfed, emerging along a
  stale route. The 400 m guard at line 246 only catches extreme cases.
- Shadow and prepass casters register the same mesh
  (`src/render/shadows.js:153`, `src/render/depthPass.js:111`, worm lines
  48 and 93). Whether Babylon render target lists honour `isVisible` is
  unverified in this codebase. The buried final spine limits the damage:
  at cutoff the head top sits about 3.8 m under the surface, so a ghost
  caster writes depth behind terrain.

## Exact proposed change

File: `src/worm/worm.js` only. Three edits.

1. Derive emergence from the blend. Replace lines 224-228 with:

```js
const eRaw = Math.min(Math.max((ch.surf - 0.02) / 0.73, 0), 1);
this._emerge = eRaw * eRaw * (3 - 2 * eRaw);
```

Values: emergence starts at `surf` 0.02, matching the groove gate, and
completes at `surf` 0.75, reached 0.53 s after press. At `surf` 0.5
(0.27 s, physics switch) emergence is 0.71, the head wave value is 0.96,
and the rider station sits at 0.96 of full height. Back under feet exactly
when surf physics engages. On release, emergence reaches zero at `surf`
0.02, 1.15 s after the button lifts, in step with the groove gate. The
0.015 visibility cutoff at line 145 and line 229 stays as is. Keep the
early return condition as `this._emerge <= 0.015 && !ch.surfActive`.

2. Clear stale history on a cold press. Add `this._wasSurf = false;` beside
line 43, then before the early return check in `update`:

```js
if (ch.surfActive && !this._wasSurf && this._emerge <= 0.015) {
  this._history.length = 0;
}
this._wasSurf = ch.surfActive;
```

The existing empty-history branch at lines 240-243 rebuilds a straight
72 m trail behind facing, so the breach aligns with the surf heading.
Quick re-press during a dive keeps history, since emergence still exceeds
0.015, and the worm resurfaces along its own path with zero snap.

3. Leave everything else untouched: sink wave, seed, warmUp, head target,
mouth, sync. No speed gate. The wake needs speed because displaced sand
needs motion; the worm answers the button alone, per Anthony's order, and
breaches 13 m ahead inside the camera frame, which reads as arrival
through the surface rather than a spawn.

## Top risk

Ghost shadow or prepass depth from the hidden mesh if Babylon render target
lists ignore `isVisible`. The buried spine should hide both behind terrain,
yet a slope can expose the frozen spine on the downhill side, since station
heights sample terrain at lay time. Mitigation inside the same commit if
the test shows a ghost: on the transition into the early return, run one
final `_writeSpine` plus `_upload` with `_emerge` forced to 0, so the last
uploaded spine sits at full sink depth everywhere.

## Test

Player POV screenshots, real browser, four beats:

1. Spawn, no input, 5 s: zero worm pixels, zero worm shadow, clean sand.
2. Hold RMB from standstill: head breaches ahead by about 0.3 s, back under
   feet as surf speed builds, full body by about 0.6 s. No frame shows a
   flat slab overhead, no camera clip through the body.
3. Release at speed: worm dives head-first and fully vanishes near 1.2 s,
   wake and groove retire on the same clock. Walk 30 m, turn 90 degrees,
   hold RMB again: breach aligns with new facing, zero sweep from the old
   dive site.
4. Tap RMB for 0.2 s repeatedly: partial breach rises and settles with no
   pop, no stuck visible state, pointer lock loss mid-hold dives the worm.

Pass criteria: worm visible only while RMB is held plus the 1.2 s dive,
breach reads as surfacing through sand in every screenshot, shadow appears
and leaves with the body.
