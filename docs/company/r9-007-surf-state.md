# r9-007 surf-state: worm visibility tied to the surf hold

## Verdict

The surf-gated emergence now present in the working tree follows the right shape. The raw right mouse hold drives a dedicated eased emergence scalar, each spine station sinks below the sand until its turn in a head-first wave, and mesh visibility toggles only while the body sits underground. Two values need adjustment before the single commit: clear the spine history while hidden, and raise the entry rate from 1.5 to 1.9 so the head breaches closer to the moment surf physics engages. Everything else in the current values holds up against the original Snow Flow surf state.

## Evidence

Original surf state, unchanged from Noniv snowflow_demo:
- `src/core/input.js:21` declares `surf: false, // RMB held`. Lines 69 to 75 set it on right button down under pointer lock and clear it on button up. Lines 50 to 57 and 108 to 112 clear it on pointer lock loss and window blur, so Esc and alt-tab end the hold cleanly.
- `src/character/controller.js:57-59` declares the eased blend `this.surf = 0` (0 walking, 1 fully surfing) plus `this.surfActive = false`.
- `src/character/controller.js:120` copies the raw hold into `surfActive` each frame. Line 123 eases `surf` toward the hold with `expDamp` at rate 2.6 entering and 3.4 leaving. `expDamp` lives at `src/core/camera.js:234`.
- `src/character/controller.js:128` starts surf physics once `surf > 0.5`, which lands 0.267 s after the press. Line 260 restores stepping once surf falls to 0.5 and speed drops, covering the momentum run-out.
- Wake gates set the precedent for low thresholds on the eased blend: `src/vfx/surfWake.js:281` lays samples while `ch.surf > 0.06 && ch.speed > 1.6`, line 335 scales wake strength by `ch.surf`, line 451 stops spray below `ch.surf < 0.15`, and `src/character/snowContact.js:77` writes the surf groove while `ch.surf > 0.02`. Sand displacement therefore starts 0.024 s after the press, well ahead of any visible body, and sells the emergence.

Worm side, current working tree `src/worm/worm.js`:
- Line 39 starts the mesh hidden, line 43 adds `this._emerge = 0` with the comment "0 underground hidden, 1 fully riding. Surf-gated."
- Lines 224 to 228 drive emergence from the literal hold: target `ch.surfActive ? 1 : 0`, rate 1.5 rising and 2.1 falling, exponential approach, NaN guard, clamp to 0..1. Using `surfActive` as the target honours Anthony's order literally, since the worm answers the button itself, while the exponential gives the eased transition the original surf blend pioneered.
- Lines 229 to 233 early-return while `_emerge <= 0.015` with the button up: mesh hidden, uniforms synced, spine work skipped.
- Line 145 sets `mesh.isVisible = this._emerge > 0.015` inside `_upload()`, so visibility follows emergence on every upload.
- Lines 188 to 197 compute centre height from terrain per station, then sink by `(1 - e) * (rad + 2.4)` where `e` is a smoothstep of `_emerge * 1.35 - t * 0.35` and `t` runs head to tail across the 63 m body (`src/worm/wormGeometry.js:6`). Head radius 2.55 m gives a 4.95 m sink against a crown 1.15 m above sand, so the hidden head sits about 3.8 m under the surface. The tail sinks by its smaller radius plus the same 2.4 m, keeping clearance along the whole body.
- Lines 289 to 298 compile pipelines in `warmUp()` with `_emerge = 1` behind the loading screen, then reset emergence to 0 and hide the mesh. The spawn slab dies here.
- Shadow and prepass casters register at lines 47 and 81 to 92 and read the same `wormTex`, so a sunk spine sinks in all three passes together, even if a render target list draws a hidden mesh.
- `src/main.js:264` calls `worm.update` after the wake update, so controller state is final for the frame when the worm reads it.

Timing check at current rates: mesh visibility flips at `_emerge` 0.015, about 0.01 s after press, while the head crown still sits near 3.8 m underground, so the toggle itself stays invisible. The crown crosses the sand near `_emerge` 0.60, at 0.611 s. The head reaches full height at `_emerge` 0.74, at 0.898 s. The tail completes near `_emerge` 1.0, effectively 2 s in. On release the head starts sinking at 0.143 s, its crown submerges at 0.243 s, and the mesh culls at 2.0 s with the body long underground. Entry reads slow against surf physics engaging at 0.267 s and the wake already throwing sand from 0.024 s. The player accelerates on an invisible board for roughly a third of a second before the head shows.

## Exact proposed change

Two edits, both in `src/worm/worm.js`, folded into the single commit:

1. Line 225: change the rising rate from 1.5 to 1.9, giving `const eRate = surfWant > this._emerge ? 1.9 : 2.1;`. Crown crossing moves from 0.611 s to 0.482 s, head full height from 0.898 s to 0.709 s, tail effectively complete near 1.58 s. The breach still travels head to tail, and the head now surfaces within about 0.2 s of surf physics engaging.
2. Inside the hidden early-return at lines 229 to 233, add `this._history.length = 0;` before `this.sync()`. The next press then takes the empty-history branch at lines 240 to 242 and seeds 40 stations trailing the current facing, so the body threads along the player wherever they walked while the worm was gone.

Keep every other value: emergence target from `surfActive`, falling rate 2.1, visibility threshold 0.015, stagger `1.35` and `0.35`, sink `rad + 2.4`, crown heights 1.15 m head to 0.04 m tail.

## Top risk

Stale spine history across a hidden interval. The early return at lines 229 to 233 freezes `_history` while the player walks away. On the next press, lines 242 to 252 unshift the new head target onto the old path, and `_writeSpine` interpolates stations along the giant segment between the two places. The emergence wave then raises a body smeared across the map from the previous surf site, visible as a long low ridge crossing the dunes during the first second. The 400 m guard at line 246 only rescues teleports. Edit 2 above removes the hazard at the source. A secondary watch item: stations sunk `rad + 2.4` under their own terrain height could poke through a lower neighbouring slope on a sharp crest, since clearance at the crown is about 2.4 m plus the small topAbove margin. The crest test below covers it.

## Test

1. Spawn, touch nothing, orbit a full turn. Expect open sand, no slab, no worm shadow.
2. Walk and run 20 s, cross a crest, look back. Expect no body, shadow, or ridge anywhere.
3. Lock the pointer, hold RMB. Expect wake sand first, head crown breaking surface near 0.5 s, full head height near 0.7 s, body rising head to tail over the next second.
4. Surf across a crest and down the far face. Expect no station poking through the lower slope during entry, ride, or exit.
5. Release RMB at speed. Expect tail-first dive, head crown under near 0.25 s, clean sand behind the glide-out, no lingering shadow after 2 s.
6. Walk 60 m away from the dive site, turn 90 degrees, hold RMB again. Expect the body threaded behind the new heading from the first visible frame, with zero ridge stretching toward the old site. This is the stale-history regression check.
7. Tap RMB three times quickly, then surf and press Esc mid-ride. Expect partial crests with soft settle on taps, and a clean dive on Esc with the worm staying gone until the next hold.
8. Screenshot every stage from the player point of view and confirm the head reads clearly at full emergence before the single commit lands.
