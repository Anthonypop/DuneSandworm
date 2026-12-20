# R9-001 Surf state and worm visibility

## Verdict

The surf gate now landing in `src/worm/worm.js` has the right shape: an eased `_emerge` value driven by `surfActive`, a per-station sink under the sand, and visibility tied to emergence. Two values need tuning before the single commit. Emergence runs slower than the surf blend it rides on, so the character surfs on empty sand for roughly 0.2 s before the crown breaches. The hidden-state early return also freezes spine history, so a re-press after turning sweeps a stale spine across the dune. Match the emergence rates to the controller rates and keep history tracking while hidden.

## Evidence

- Input is a clean held flag. `input.surf` starts false (`src/core/input.js:21`), right mouse down sets it true only under pointer lock (`src/core/input.js:68-71`), right mouse up clears it (`src/core/input.js:73-75`), and pointer lock loss plus window blur both clear it (`src/core/input.js:52-57`, `src/core/input.js:108-113`). Alt-tab reads as a release for free.
- The controller splits intent from blend. `surfActive` copies `input.surf` each frame (`src/character/controller.js:120`), then `surf` eases toward 1 at rate 2.6 and toward 0 at rate 3.4 through `expDamp` (`src/character/controller.js:123`, defined `src/core/camera.js:234-236`). Surf physics takes over at `surf > 0.5` (`src/character/controller.js:128`), about 0.27 s after the press. Gait stops at the same threshold (`src/character/controller.js:260`).
- Existing surf effects key off the eased value with small thresholds. The wake lays samples at `surf > 0.06` with `speed > 1.6` (`src/vfx/surfWake.js:281`), scales strength by `surf` itself (`src/vfx/surfWake.js:335`), and shows its mesh only while amplitude survives (`src/vfx/surfWake.js:294`). Ground contact runs the surf groove at `surf > 0.02` (`src/character/snowContact.js:77`).
- The worm gate under review: `_emerge` starts at 0 (`src/worm/worm.js:43`), eases toward `surfActive` at rate 1.5 rising and 2.1 falling (`src/worm/worm.js:224-228`), and `_upload()` shows the mesh at `_emerge > 0.015` (`src/worm/worm.js:145`). `warmUp()` forces emergence for pipeline compile, then resets to hidden (`src/worm/worm.js:289-298`). Spawn slab is covered.
- Breach timing from the sink maths: head station top sits 1.15 m above sand at full emergence, sink depth is `(1 - e) * (rad + 2.4)`, about 4.95 m at the head (`src/worm/worm.js:190-196`). The crown clears the surface near `_emerge = 0.50`. At rise rate 1.5 that lands about 0.47 s after the press, while surf physics starts at 0.27 s. The tail finishes last by design, since the emergence wave subtracts `t * 0.35` along the body (`src/worm/worm.js:194`).
- Hidden freeze: at `_emerge <= 0.015` with the button up, `update()` returns before the head target and history work (`src/worm/worm.js:229-233`). History therefore holds the last surf path. The head target sits 11 m ahead of the character (`src/worm/worm.js:148-154`) and samples commit every 0.45 m (`src/worm/worm.js:245-247`), so a player who walks and turns while hidden re-presses onto a spine recorded somewhere else. The first visible frames sweep that spine to the new heading.
- Exit tail: fall rate 2.1 submerges the crown in about 0.33 s, good. Visibility holds until `_emerge` reaches 0.015, about 2.0 s after release. The mesh renders buried for most of that window, and shadow plus prepass casters share the same mesh (`src/worm/worm.js:46-48`, `registerPrepass`), so a buried shadow caster keeps writing depth under the dune.

## Exact proposed change

Two edits in `src/worm/worm.js`, values only plus one removed branch.

1. Rates at `src/worm/worm.js:225`: change `1.5 : 2.1` to `2.6 : 3.4`, matching `controller.surf` exactly (`src/character/controller.js:123`). Crown breach moves to about 0.27 s, aligned with the surf physics switch. Crown submergence on release moves to about 0.20 s.
2. Thresholds at `src/worm/worm.js:145` and `src/worm/worm.js:229`: change `0.015` to `0.06`, matching the wake gate (`src/vfx/surfWake.js:281`). At `_emerge = 0.06` the head sink still holds the crown about 3.7 m under the sand, so hiding there shows zero pop. Buried rendering after release drops from about 2.0 s to about 0.83 s.
3. Delete the early return at `src/worm/worm.js:229-233`. Let head target, history, spine write, and upload run every frame; `_upload()` already hides the mesh through the threshold. History stays glued to current position and facing while hidden, so every press breaches along the live heading. Cost is one 96-station spine write per frame, the same work the visible path already does.
4. Add one line at the top of `sync()` (`src/worm/worm.js:258`): `this.mesh.isVisible = this._emerge > 0.06;` The invalid-state and teleport paths return through `sync()` (`src/worm/worm.js:217`, `223`, `236`, `244`) with visibility unwritten. A single writer in `sync()` closes every stale-visibility path, mirroring the wake at `src/vfx/surfWake.js:294`.

## Top risk

Shadow and prepass behaviour for a buried mesh. Casters register the same mesh into cascade and depth render lists, and the wake precedent suggests `isVisible` gates all three passes. That assumption carries the whole gate: if a render list ignores `isVisible`, the spawn slab returns as a shadow with no body, or as a depth hole in the prepass. The spawn test below checks shadow first for exactly this reason. Secondary risk: deleting the early return keeps `heightAt` sampling alive while hidden, 96 terrain samples per frame on top of the wake and contact work. Frame time at spawn is the check.

## Test

1. Spawn, hands off, 5 s: no worm body, no worm shadow, no depth artefact on the sand. Screenshot.
2. Pointer lock, hold right mouse: crown breaches about 0.27 s after the press as surf physics engages, emergence wave runs head to tail, wake spray joins once speed passes 1.6 m/s. Screenshots at press plus 0.3 s and plus 1.2 s, zero single-frame pop.
3. Release at speed: crown submerges in about 0.2 s, mesh off by about 0.83 s, character coasts out over clean sand. Screenshot at release plus 0.5 s.
4. Walk hidden for 10 s with several turns, then press: breach follows current heading with a continuous spine curve, zero sweep from the old path.
5. Crest case: surf over a dune crest, release on the far slope, watch the tail through the dive. Per-station terrain height at `src/worm/worm.js:188` should keep every station buried once its wave turn passes.
6. Alt-tab mid-surf, return: worm buried, surf cleared by the blur handler, fresh press breaches cleanly.
7. Frame time at spawn with the worm hidden, compared against the early-return build. Pass means no visible regression in the overlay timings.
