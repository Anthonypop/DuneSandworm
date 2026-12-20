# R5 Employee 16: Audio Study

Scope: read-only study. Pristine Snow Flow in `~/workspace/snowflow-reference`, prior maps `16-audio.md` and `r2-16-audio.md`, and the current `src/game/audio.js` plus its wiring in `src/main.js` and `src/core/input.js`. Only this note was written.

## Verdict up front

Snow Flow ships zero audio. A grep for audio, AudioContext, and sound across its `src/`, `index.html`, and `package.json` returns only false positives inside the words light shafts and sounds in a shader comment. There is no audio module, no audio dependency, and no gesture handling reserved for sound. Audio is a pure addition, so the safe pattern is to hang it off gestures and frame state that already exist, while touching the render path zero times.

The current `GameAudio` is exonerated from the black scene. Detail and reasoning sit in the black-scene section below.

## Teach-back: the pristine gesture and click flow

Boot order in pristine `src/main.js`:

1. `boot()` grabs canvas `#view`, checks `navigator.gpu`, creates the WebGPU engine, builds scene, sky, shadows, depth pass, terrain, character, figure, spray, contact, wake, spells, post chain, and overlay, in that order.
2. `initInput(canvas, { onToggleOverlay })` runs after the overlay exists and before the warm-up block. Input listeners therefore register while the boot screen still covers the canvas.
3. Warm-up compiles pipelines and renders three real frames behind the loading screen.
4. `engine.runRenderLoop(...)` registers the frame loop, then `loading.done()` fades the boot screen and shows the hint: click to look, wasd to move, f1 for settings. The hint has `pointer-events: none`, so the first real click lands on the canvas.
5. There is no title gate and no started flag. The world simulates from the first frame, click or no click. The click exists for one job: pointer lock.

Input design in pristine `src/core/input.js`:

- One mutable `input` struct. Systems poll it. No events fire into game code and nothing allocates per frame. This is the house style any audio hook should follow.
- Canvas `click` requests pointer lock when unlocked. That click is the one guaranteed, deliberate user gesture in the whole flow.
- `pointerlockchange` sets `input.locked` and clears held keys, surf, and spell hold on unlock, so the character never runs off while unfocused. Window `blur` clears the same held state.
- Mouse look, right-button surf, and wheel zoom only register while locked. Keyboard state registers whether locked or not: WASD and arrows feed `pollInput()`, digits 1 to 5 set `input.spellPressed`, digit 2 also sets the held flag, F1 and Backquote toggle the overlay through the hook passed to `initInput`.
- Frame rhythm: `pollInput()` at the top of the loop, every system updates and reads the struct, `scene.render()`, then `endFrame()` clears look, zoom, and `spellPressed` at the very end. Edge flags therefore survive the whole frame. `SpellSystem._dispatch()` reads `spellPressed` mid-frame and leaves it standing for any other reader that frame.

Two facts matter for audio. First, keyboard play can begin before any click, because keys register unlocked. Second, `character.speed01` already exists in the pristine controller, normalised against surf max speed for FOV and wind. The wind bed has a ready-made driver from day one.

## Where audio safely hooks

Ranked by safety, smallest first:

1. **Gesture unlock beside `initInput`.** Construct `GameAudio` next to the overlay, after the post chain, before warm-up. The constructor only sets fields, so construction is free and cannot fail. Register the unlock listener in the same breath, so it exists before `loading.done()` reveals the hint. The canvas click that requests pointer lock doubles as the audio unlock. Two listeners on one click coexist fine; neither calls `preventDefault` or `stopPropagation`.
2. **Per-frame bed update after `character.update`, before `scene.render()`.** `speed01` is fresh at that point. Placing `audio.update(dt, character.speed01, airborne)` anywhere between `pollInput()` and `endFrame()` is safe, because the call only writes WebAudio parameters. It reads no scene state and writes none back.
3. **One-shot triggers from edge flags inside the frame.** `input.spellPressed` for ability, and later `breachPressed`, `landedPulse`, and objective events where those systems exist. Reading the struct keeps the house style: input stays event-free, audio stays a poller like every other system.
4. **Mute as an input edge flag.** Add `mutePressed` to the struct, set it on KeyM keydown, clear it in `endFrame()` beside `spellPressed`. The frame loop reads it and calls `toggleMute()`. This matches how the current build already does it.

Hooks to avoid: constructing the AudioContext during boot or warm-up (autoplay policy leaves it suspended and some browsers warn), starting audio from `loading.done()` (no gesture has happened), and any audio code inside shader, material, or render-target setup (zero reason to be there).

## Autoplay rules that govern the design

- Browsers start an AudioContext in the `suspended` state when it is created before user activation. Sound stays silent until `resume()` succeeds inside or shortly after a qualifying gesture.
- Qualifying gestures are discrete acts: click, tap, key press. Mouse move, wheel, and scroll do not count. Pointer lock itself also needs a click, which is why the existing click is the natural unlock.
- Create and resume the context synchronously inside the gesture handler. Awaiting boot steps, fetches, or timers between the gesture and `resume()` risks losing the activation window, and Safari is the strictest about this.
- `resume()` returns a promise. It can reject or stay pending when policy blocks it. Swallow the rejection and retry on the next gesture. Every later click and key press is a free retry, so the unlock listener should stay registered and stay idempotent.
- Mobile browsers add an `interrupted` state, for example after a phone call. Treat it like `suspended`: resume on the next gesture.
- Safari historically exposes `webkitAudioContext`. Check both names.
- Mute state chosen before the context exists must apply at creation, so a player who muted first never hears a blip.

The current `audio.js` already honours most of this: context creation waits for `start()`, resume covers `suspended` and `interrupted`, rejections are swallowed, repeat `start()` calls only resume, mute before start opens silent, and every method is guarded so the frame loop needs no checks of its own.

## Audit of the current audio.js and its wiring

What is sound:

- Zero audio files. Wind, hiss, rumble, sub sine, whooshes, thuds, and chimes are all synthesised from generated noise buffers, oscillators, filters, and gain envelopes. Master gain 0.32 into a gentle compressor.
- `start()` builds the graph inside try/catch and closes a half-built context on failure, so a retry starts clean. `update()` and every one-shot carry their own guards. One-shot nodes disconnect on `onended`. `update()` allocates nothing per frame.
- Wiring in `src/main.js` follows the safe pattern above: construct with the game layer, `canvas` click calls `audio.start()`, edge flags fire ability and breach, `landedPulse` fires land, objective events fire chime, `audio.update(dt, character.speed01, character.airborne)` runs once per frame before render.

Gaps worth fixing in the rebuild:

1. **Click-only unlock.** A keyboard-first player gets silence until the first canvas click, and touch buttons never produce a canvas click, so touch play can stay silent for a whole session. Add keydown and touch or pointerdown on the touch layer as unlock gestures. All are qualifying gestures and `start()` is idempotent.
2. **`start()` overpromises.** It returns true once the graph exists, even while the context is still `suspended` and silent. Prior maps describe the return as audio live. Either rename the meaning in the doc comment or check `ctx.state === "running"` before claiming live.
3. **One-shots scheduled while interrupted queue up.** `currentTime` freezes in `suspended` and `interrupted`, so breach, land, and chime calls made in that state stack at one frozen timestamp and can burst together on resume. Gate one-shots on `state === "running"`, or drop them while paused. Beds are continuous and recover on their own.
4. **Optional `breach01` is never passed.** The r2 map requested `audio.update(dt, character.speed01, character.airborne, character.breach01)` for true arc tracking. Current wiring omits it and falls back to smoothed air time. Harmless, and a one-line upgrade when the controller exposes the value.
5. **First-click allocation hitch.** `start()` generates a 2.5 second noise buffer and a 3 second brown noise buffer inside the click handler. Trivial on desktop, a possible small hitch on a weak phone. Acceptable, and worth knowing before blaming the renderer for a first-click stutter.

## Black-scene verdict

Audio cannot explain the black scene. Four independent reasons:

1. **No render surface.** `audio.js` imports nothing. It touches no Babylon scene, mesh, material, shader, canvas, DOM node, or CSS. Its graph ends at `ctx.destination`, the speakers. There is no code path from a gain node to a pixel.
2. **Timing.** The black frame is present from the title backdrop onward, before any click. Before the first click, audio has run only its constructor, which sets plain fields, and per-frame `update()` calls that return early because no context exists yet. The context, buffers, and beds are created inside the click handler, after the black frame already exists.
3. **Failure isolation.** Every entry point is try/caught or guarded. Even a hypothetical audio throw lands inside `audio.js` and the frame loop continues to `scene.render()`. A dead frame loop would freeze the HUD timer and speed readout, and the reported symptom has both running live over the black scene.
4. **Listener independence.** The audio click listener sits beside the pointer-lock listener and the started-flag listener. None of them blocks the others, and none touches rendering state.

Falsification test, if anyone wants belt and braces: comment out the `GameAudio` import and its call sites, or gate them behind a `?noaudio=1` param, then screenshot. Prediction: the frame stays exactly as black. The hunt belongs in the render path: sky, terrain shading, post, camera matrices, and the additions that write into them.

## Step 10: smallest addition plan

Assumes the rebuild has a rendering scene with the pristine input struct and `character.speed01`. Audio lands as one new file plus a handful of lines in `main.js` and `input.js`. No shader, material, or scene changes. Rollback is deleting those lines.

1. Copy `src/game/audio.js` across unchanged first. It is already guarded and file-free. Apply the three small fixes from the audit as a separate, reviewable edit: multi-gesture unlock stays in `main.js`, one-shot gating on `running` state and the `start()` doc correction land in `audio.js`.
2. In `main.js`, import `GameAudio`, construct it beside the overlay, and register one unlock function on canvas click and window keydown. Both call `audio.start()`. Registration happens before warm-up so the listener predates the hint.
3. In `input.js`, add `mutePressed` to the struct, set it on KeyM, clear it in `endFrame()`. Three small edits, same pattern as `spellPressed`.
4. In the frame loop, after `pollInput()`: if `mutePressed`, toggle mute. If `spellPressed`, fire `ability()`. After `character.update`, call `audio.update(dt, character.speed01, false)` until a real airborne flag exists, then pass it. Breach, land, and chime hooks each add one line at the moment their source system lands in the rebuild. Audio never invents flags for itself.
5. Expose `audio` on the existing global handle beside the other systems, for console checks of context state and mute.

Acceptance checks:

- `node --check src/game/audio.js` passes. It passes today.
- Load, wait, screenshot before any click: scene renders, silence, no console errors. This also re-proves the black-scene verdict in the rebuild.
- Click once: pointer locks and wind bed fades in. Press M twice: mute and unmute with no clicks or zipper noise. Press 1 to 5: ability whoosh per cast. Ride fast: wind brightens with speed.
- Keyboard-first reload: press W before clicking. Audio unlocks from the key press and the bed is audible.
- Esc to unlock, click to relock: audio keeps running, no double beds, no restart of the graph.
- Player POV screenshot at the same gate as every other step, per standing orders. Audio changes no pixels, so the shot should match the previous step exactly. Any visual delta means something else moved.

## Risks

- Levels are reasoned, still unheard in a real browser beside camera shake and spray. One listening pass on Anthony desktop Chrome settles master level and bed balance. Constants sit at the top of the file and in short formulas, so tuning stays a one-line edit each.
- The 34 Hz sub sine will vanish on laptop speakers. The brown noise rumble carries the effect there by design.
- Autoplay behaviour varies by browser and by site engagement history. The multi-gesture retry pattern covers the variance; a silent first session on a strict browser resolves at the first click or key press.
