# E9 Restart Flow: State Reset Checklist and NaN Sanitize

Scope: note only. No code changed. Sources read: `src/main.js` run loop, `src/core/input.js`, `src/game/objectives.js`, `src/game/hud.js`, `src/game/compass.js`, `src/character/controller.js`.

## 1. Current flow, as built

1. `KeyR` keydown sets `input.restartPressed` (`src/core/input.js:145`). Repeat events return early, so holding R fires once.
2. The frame loop checks the edge flag after `pollInput()` and before `character.update` (`src/main.js:310`): `objectives.restart(character)`, then `hud.showMessage("Collect 12 spice blooms", 3)`.
3. `endFrame()` clears `restartPressed`, so one press equals one restart.
4. End states point back at the same path: won and timeup messages both say press R to ride again (`src/main.js`, objective event branch). There is no restart button and no touch restart path found in `src/ui` or the touch apply step.

## 2. What restart resets today

Inside `Objectives.restart(controller)` (`src/game/objectives.js:211`):

- [x] `spice = 0` (score alias follows, it is a getter)
- [x] `timeLeft = TIME_LIMIT` (120)
- [x] `state = "playing"`, `_endT = 0` (clears won gold lift and timeup dim and sink)
- [x] Every pooled burst hidden via `_hideBurst` (active, age, delay zeroed, meshes disabled)
- [x] Blooms re-scattered in the staggered chain at `FIRST_DISTANCES` 45 to 156 m, `spawnT` staggered by index
- [x] `_placed = true`, nearest bearing and distance recomputed, markers animated once so the first rendered frame is already correct
- [x] HUD message replaced with the collect prompt, 3 second hold

Safe in any state, including mid run. That part is sound. Keep it.

## 3. What restart does not reset (gaps to decide, in order)

Restart today is an objectives reset wearing a run reset label. The rider keeps riding from wherever the last run ended. Decide each row: reset, keep by design, or document as kept.

| System | State kept across restart | Risk if kept | Owner file |
| --- | --- | --- | --- |
| Character | position, velocity, facing, speed, lean, airborne, breach state, streak | New clock starts mid breach at full sprint, or facing a dune wall with blooms behind the placement cone logic still fine but the view wrong | `src/character/controller.js` |
| Camera rig | yaw, distance, trauma, spring state | Trauma shake from the landing pulse carries into the fresh run | `src/core/camera.js` |
| Worm and figure | pose phase, cloth sim state, scarf | Cloth keeps old velocity, can snap on the first frames | `src/worm`, `src/character/cloth.js` |
| Terrain deformation | carved groove, wake stamps | Old track stays visible. Probably keep: the sand remembering is a feature. Say so in one line | `src/terrain/deformation.js` |
| Particles and wake | live spray, surf wake ribbon | Stale spray hangs over a fresh start | `src/vfx/particles.js`, `src/vfx/surfWake.js` |
| Spells | active casts, cooldowns | A live sweep or ribbon crosses the restart boundary | `src/spells` |
| Audio | mute kept (correct), but wind and breach layers follow speed and airborne | Follows character, fixes itself if character resets | `src/game/audio.js` |
| HUD and compass | spice, time, bearing all derive from objectives each frame | Self healing, no reset needed beyond the message already shown | `src/game/hud.js`, `src/game/compass.js` |
| `started` gate | stays true once clicked | Correct. Restart must never re-arm the title gate or freeze the clock | `src/main.js` |
| Input held flags | surf, sprint, breach held state | A key held through restart keeps applying. Correct for held keys, but verify no stuck edge flag survives | `src/core/input.js` |

Recommended minimum for a true run reset: character to spawn (origin, `y = terrain.heightAt(0, 0)`, velocity zero, facing reset, airborne false), rig trauma zeroed and yaw snapped behind facing, bursts and spray cleared, spells cancelled. Terrain deformation kept on purpose. Everything else derives.

Order matters if character resets: reset character first, then `objectives.restart(character)` so blooms scatter ahead of the spawn facing, then rig snap, then HUD message. Current order in `main.js` already puts restart before `character.update`, so a reset inserted there lands before the frame simulates. Good slot. Keep it.

## 4. NaN sanitize

### 4.1 Where NaN can enter today

- `objectives.update`: `dt` NaN becomes 0 through `dt || 0`, then clamped. Safe.
- `facing` NaN becomes 0 through `controller.facing || 0` in both update and restart. Safe, but silent: blooms scatter toward yaw 0 while the rider faces elsewhere.
- `position.x` or `position.z` NaN: no guard anywhere. This is the hole. One NaN coordinate poisons everything downstream and never heals:
  - `_scatter` and `_place` write NaN into every marker `x`, `z`. `_groundY` guards its own return with `Number.isFinite`, so `groundY` stays 0, but `x` and `z` stay NaN.
  - Collect test: NaN comparisons are false, so nothing ever collects.
  - Recycle test: also false, so strays never respawn. The run is permanently dead with a live clock.
  - `_updateNearest`: `dist < best` is false for NaN, so bearing keeps its stale value and `nearestDistance` stays `Infinity`. Compass guards non-finite facing and distance, so it hides rather than lies. HUD guards `timeLeft` the same way. The failure reads as an empty world, which is hard to diagnose.
  - Marker animation writes NaN positions and scales into meshes. Babylon may cull or smear them; either way the blooms vanish.
- `timeLeft`: only decremented by the clamped step, so NaN cannot enter unless written from outside. `spice` likewise. Both are public fields, so a debug panel or future save load could write NaN in.
- Character side: controller integrates velocity into position with no finite check, and `speed`, `lean`, `streak01` all derive from velocity and facing. A NaN there feeds camera, audio, HUD speed, and objectives in one frame. Cloth already self heals non-finite particles (`src/character/cloth.js:606`), which is the pattern to copy.

### 4.2 Sanitize checklist

One helper, used at boundaries only, no per frame allocation:

```js
const finiteOr = (v, fallback) => (Number.isFinite(v) ? v : fallback);
```

- [ ] Restart snapshot: sanitize `px`, `pz`, `facing` with `finiteOr(..., 0)` before scatter. If position was non-finite, fall back to spawn origin and log one console warning naming the bad field. Restart then doubles as the recovery path: press R, world heals.
- [ ] Update entry: same sanitize for `px`, `pz`, `facing` each frame, cheap, three checks. A poisoned frame places nothing and collects nothing, the next clean frame recovers.
- [ ] Marker write: in `_place`, assert finite `x`, `z`, `groundY` after computing; on failure place at the rider point plus forward offset. No marker ever holds NaN.
- [ ] Public fields: clamp on read in update, `timeLeft = finiteOr(this.timeLeft, TIME_LIMIT)` bounded 0 to `timeTotal`; `spice` floored and bounded 0 to `spiceGoal`. HUD already floors and guards, this makes the source true too.
- [ ] Nearest: if `best` is still `Infinity` after the loop, keep last bearing but set distance `Infinity` explicitly. Compass already treats that as no target. Document the contract in the objectives header.
- [ ] Controller guard: after integration, if position or velocity is non-finite, reset that vector to spawn or zero and zero `speed`, `lean`, `streak01`. Mirror the cloth self heal. One check per frame, branch never taken in normal play.
- [ ] `dt` in main loop: `dtMs` from `performance.now()` deltas is clamped above at 100 but a NaN delta would pass `dtMs > 100` as false and poison `time`. Add `if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 16;` beside the existing clamp.
- [ ] Audio and HUD already guard their inputs (`Number.isFinite` checks in both). No change. They are the model, not the problem.
- [ ] Never sanitize by writing 0 into a live position mid run without the warning log. Silent teleport to origin looks like a bug; logged recovery reads as a save.

### 4.3 What not to do

- No global NaN sweep over every system per frame. Boundaries only: input snapshot, marker write, controller integration, clock delta.
- No `isNaN` global form; it coerces. `Number.isFinite` everywhere, matching existing code.
- No restart on NaN detection automatically. Heal the value, log it, let the player press R. Auto restart mid breach would feel like a crash.

## 5. Verification matrix

Run each from won, timeup, and mid run states:

- [ ] Press R: spice 0 of 12, clock 2:00, five blooms in a staggered chain ahead, spawn-in replays, no burst visible, message shows once.
- [ ] Hold R: exactly one restart. Release and press again: second restart works.
- [ ] Press R mid breach and at full sprint: result matches the section 3 decision, no camera snap beyond the decided one, no cloth explosion.
- [ ] Press R before first click (title up): clock must not start burning; `started` gate still owns that.
- [ ] Inject NaN: set character position x to NaN from console, ride one frame, press R. Blooms reappear ahead of spawn, compass target returns, one warning logged, spice and clock sane.
- [ ] Inject NaN into `objectives.timeLeft` and `spice`: next frame clamps both, HUD never shows NaN, win and timeup still reachable.
- [ ] Collect to 12 after a NaN recovery: won fires, gold lift plays, R restarts clean. Then idle to timeup after recovery: same.
- [ ] Mute survives restart, settings survive restart, deformation track survives if kept by design.

## 6. Decision needed from CEO

One question: is R a fresh run (character back at spawn) or a fresh hunt (rider keeps position, new blooms and clock)? Current code is the second. The checklist above supports either; section 3 rows flip between reset and keep depending on the answer. NaN sanitize in section 4 is needed under both.
