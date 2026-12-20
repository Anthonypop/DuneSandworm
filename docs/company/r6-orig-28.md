# R6 Orig-28: Step 10 Procedural Audio

## Verdict

Approve one small Step 10 diff. Add one new audio file plus about ten lines in `src/main.js`. Touch zero shader files, zero material code, zero scene setup. Audio reads frame state and writes WebAudio params only. Render risk stays near zero through isolation.

## Teach-back: original code

- Original Snow Flow ships zero audio. Grep across `snowflow-reference/src` and `index.html` finds zero `AudioContext`, zero audio module, zero sound asset. One shader comment holds the word sounds. Step 10 adds a fresh system beside a silent base.
- Boot order in `src/main.js`: build engine, scene, sky, terrain, character, figure, spray, contact, wake, spells, post, overlay. Line 166 runs `initInput(canvas, ...)`. Lines 173 to 189 run warmUp and whenReady gates. Line 207 starts `engine.runRenderLoop`. Line 285 runs `loading.done()`.
- First click has one job in original code. `src/core/input.js` lines 46 to 48 request pointer lock on canvas click. Hint text guides the player toward that click. A second click listener for audio coexists cleanly. Neither listener blocks the other.
- Keys work before pointer lock. WASD registers through window keydown in `input.js`. A keyboard-first player can move before any click. Audio unlock needs keydown plus pointerdown coverage. Click alone leaves keyboard and touch starts silent.
- Input style: one mutable `input` struct, polled each frame, edge flags cleared in `endFrame()` at `input.js` lines 146 to 151. `spellPressed` survives the full frame. Audio follows the same style. Audio polls state and fires zero events into game code.
- Ready driver: `character.speed01` at `controller.js` line 55, comment says normalised for FOV and wind. Line 140 clamps speed over surf max into 0 to 1. Wind level and brightness can read this value each frame.
- Extra ready signals: `character.surf`, `character.streak01`, `character.footfall`, `character.footImpact`. Rumble can follow surf times speed. Chime waits for a spice or objective event from its own step. Audio invents zero game flags.
- Prior company notes agree: r5-16 clears audio from the black scene and ranks gesture unlock first. r4-26 gives the module shape, mute layers, and gate checks. r5x-c09 gives rumble layer detail for later worm steps.

## Exact proposed small diff

### New file: `src/audio/gameAudio.js`

Old value: file absent.
New value: one `GameAudio` class, zero imports, zero assets, zero dependencies.

- Constructor sets plain fields and reads stored mute choice inside try and catch. Constructor creates zero audio nodes.
- `start()` runs inside a user gesture. It reads `window.AudioContext` then `window.webkitAudioContext`, builds the graph once, resumes on repeat calls, swallows resume rejection, returns false on any failure. Half-built context closes on failure so a retry starts clean.
- Wind bed: looped generated white noise, bandpass filter, slow LFO on centre frequency for gusts. Level and brightness rise with `speed01`. Low floor at standstill keeps the desert alive.
- Rumble bed: looped generated brown noise, lowpass near 70 to 165 Hz, plus sub sine near 34 to 49 Hz. Level follows surf times speed, plus a `setWorm(level01)` setter for later worm steps. Ships at worm level 0.
- Chime: `chime()` plays a short pentatonic sine climb with soft gain envelope. Zero callers in Step 10. Spice step wires one call line later.
- Ability whoosh: `ability(key)` for keys 1 to 5, filtered noise sweep, per-key pitch. Optional inside Step 10 scope. Cut it first if CEO wants a smaller diff.
- Master chain: gain 0.32 into compressor, threshold -18 dB, ratio 6, into destination. Every bed and one-shot routes through master.
- `update(dt, state)` reads `speed01`, `surf`, `streak01`. It clamps each value into 0 to 1, maps NaN to 0, smooths levels, moves params with `setTargetAtTime`. Zero allocation per frame through a hoisted state object in main.
- `toggleMute()` and `setMuted(muted)` work before `start()`. Choice applies at graph creation. Mute ramps master gain over about 30 ms. Choice persists in `localStorage` under one key, wrapped in try and catch.
- One-shots check `ctx.state === "running"` before scheduling. Suspended time freezes `currentTime`, and queued one-shots can burst on resume. Gate drops them instead.
- `visibilitychange` suspends on tab hide and resumes on return only after a prior start.

### Edit 1: `src/main.js` imports, near line 35

Old value: `import { whenReady } from "./core/gpuUtil.js";`
New value: same line, plus one added line after it:
`import { GameAudio } from "./audio/gameAudio.js";`

### Edit 2: `src/main.js` after line 166

Old value: `initInput(canvas, { onToggleOverlay: () => overlay.toggle() });`
New value: same line, plus:

```js
const audio = new GameAudio();
const startAudio = () => audio.start();
window.addEventListener("pointerdown", startAudio);
window.addEventListener("keydown", (e) => {
    if (e.code === "KeyM" && !e.repeat) audio.toggleMute();
    startAudio();
});
```

Toggle runs before start, so M as first key opens already muted. Listeners register before warmUp, so they exist before the hint shows. `start()` stays idempotent, so listeners stay installed all session and revive a suspended context on the next gesture. `src/core/input.js` stays untouched. KeyM is free today.

### Edit 3: `src/main.js` frame loop, after line 245

Old value: `spells.update(dt, rig.camera.position);`
New value: same line, plus one call before `scene.render()` at line 258:

```js
audio.update(dt, _audioState);
```

Fill `_audioState` fields from `character.speed01`, `character.surf`, `character.streak01` just before the call. Hoist `_audioState` beside `_vel` near line 39. Spell edge read, if ability whoosh ships: `if (input.spellPressed) audio.ability(input.spellPressed);` beside the update call.

### Edit 4: `src/main.js` debug handle, lines 288 to 291

Old value: `overlay, terrain, sky, shadows, post, depthPass,`
New value: `overlay, terrain, sky, shadows, post, depthPass, audio,`

Console gate checks gain `SNOWFLOW.audio.toggleMute()` and `SNOWFLOW.audio.chime()`.

## Risks

- NaN dt: SNOWFLOW_NOTES.md records the black scene root cause. dt 0 fed division, lean and carve went NaN, camera roll inherited NaN. Audio adds zero writes into character, camera, or scene state, so audio cannot feed that chain. Audio still guards its own maths: NaN inputs map to 0, dt gets clamped inside `update()`, zero division by dt anywhere. `S.freezeTime` gives dt 0 at main line 212. Audio holds current levels under freeze.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move, final, common stay banned as shader identifiers. Step 10 edits zero WGSL files and adds zero shader identifiers. Words like filter inside JS audio code carry zero WGSL risk. Keep the ban scoped to shader files during review.
- Stock materials: Step 10 adds zero Babylon materials, zero meshes, zero lights. The stock material compile trap from SNOWFLOW_NOTES.md stays untouched.
- warmUp: audio needs zero warmUp gate. Context creation waits for a gesture, well after warmUp and `loading.done()`. Constructor work stays field writes only, so boot timing holds. First gesture builds noise buffers inside the handler. Cost is small on desktop, possible brief hitch on a weak phone. Accept and note it at the gate.
- Autoplay policy: context created before activation starts suspended. Gesture-first creation plus idempotent retry on every pointerdown and keydown covers browser variance. Safari needs synchronous creation inside the handler. Keep zero awaits before `start()`.
- Levels stay unheard until a listening pass. Master 0.32 plus compressor caps peaks. Sub sine near 34 Hz vanishes on laptop speakers. Brown noise rumble carries the effect there. Tune constants only after hearing it.
- Stale stored mute can confuse a first listen. Gate checklist covers reload behaviour. M fixes it in one press.
- Listener leak risk stays low. Two window listeners, session lifetime, zero removal needed. `dispose()` exists for tests.

## Screenshot gate criteria

- Player POV screenshot in Anthony Chrome after load, before any click: scene renders, terrain and character visible, silence, zero console errors. Shot matches prior step framing.
- Click once: pointer locks, wind fades in, screenshot shows movement with W held. Visual delta versus prior step stays zero. Any visual change means another system moved.
- Surf fast: wind brightens, rumble rises. Press M twice: mute and unmute, click free. Press 1 to 5: whoosh per cast if shipped.
- Reload, press W before clicking: audio unlocks from key press. Reload with mute stored: silence until M.
- Esc unlock, click relock: audio continues, single bed, zero restart. Tab switch away and back: silence away, sound returns.
- `node --check src/audio/gameAudio.js` passes. Headless guard test with zero window: every method runs, `start()` returns false, mute flips cleanly. Fake context test covers NaN inputs, dt 0, mute before start.
- Diff guard: one added file, `src/main.js` diff near ten lines, zero shader edits, zero settings value changes, LICENSE untouched.

## Revert point

Revert the Step 10 commit alone and return to the prior green commit recorded at landing time. Manual revert: delete `src/audio/gameAudio.js`, remove the import line, the listener block, the update call, and the debug handle word from `src/main.js`. Zero other files change, so revert restores the exact prior tree. Stored mute key in localStorage can stay. Silent tree ignores it.
