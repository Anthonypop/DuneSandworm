# R6 Orig 18: Step 10 Procedural Audio

Verdict: GO, in sequence. Land after the Step 9 gate passes. One new JS file plus about 12 lines in main.js. Zero render path edits.

## Teach-back: relevant original code

- Original Snow Flow ships zero audio. Grep of snowflow-reference src and index.html finds zero AudioContext, zero audio module, zero sound files. Audio is a pure add-on. Prior notes: r5-16-audio.md, r4-26-audio.md, r5x-c09-worm-sound.md.
- Boot order in src/main.js: build scene systems, overlay line 165, initInput line 166, warmUp block lines 173 to 196, runRenderLoop line 207, loading.done line 285. World runs before any click. Click only takes pointer lock, input.js lines 46 to 48.
- Input style: one mutable struct, systems poll it, endFrame clears edge flags. input.spellPressed lines 24 to 25, set on Digit1 to Digit5, cleared line 150. Keys work before pointer lock, so a keyboard first player can move before any click.
- Ready signals today: character.speed01 controller.js line 55, comment says for FOV and wind. character.surf line 58, eased 0 to 1. character.streak01 line 83. character.footfall line 96. Zero airborne flag exists in the clean tree.
- Frame order: pollInput line 215, character.update line 222, spells.update line 245, scene.render line 258, endFrame line 282. dt line 212: clamped to 100 ms, zero under freezeTime.
- Old tree proof: DuneSandworm src/game/audio.js, 610 lines, zero files, master 0.32 into compressor, wind band noise, brown noise rumble plus sub sine, pentatonic chime, mute ramp, finite guards, one-shot nodes disconnect on ended. Port the recipes, shrink the API to clean tree signals.

## Exact proposed small diff

New file: src/audio/gameAudio.js, about 260 lines, exports GameAudio.

- constructor(): sets fields only. Reads stored mute in try and catch. Creates zero audio nodes.
- start(): first gesture only. Looks up AudioContext, then webkitAudioContext. Builds master gain 0.32 into compressor into destination. Wind bed: looped white noise, band node, gain, slow LFO on band centre. Rumble bed: looped brown noise, low node, gain, plus sub sine 34 to 49 Hz. Repeat calls only resume a suspended or interrupted context. Try and catch wraps build. Failure returns false, game stays silent.
- update(dt, speed01, surf): per frame bed levels. Wind level and centre rise with speed01. Rumble level follows surf times speed01, small floor at rest. Moves use setTargetAtTime. Zero allocation.
- chime(): one pentatonic sine note plus soft harmonic, short decay, climbs on quick repeats, resets after a quiet gap. Dormant in Step 10. Spice or objective step calls it later, one line there.
- toggleMute(): flips flag, ramps master gain over about 30 ms, stores choice in try and catch. Works before start. Muted first press opens silent at start.
- Guards: every method returns quiet with zero context. One-shots fire only when ctx.state equals running, so a suspended clock queues zero bursts.

File: src/main.js. Three insertion points.

1. Line area 36, after loading import.
Old: `import * as loading from "./core/loading.js";`
New: same line, plus `import { GameAudio } from "./audio/gameAudio.js";`

2. Line area 166, after initInput.
Old: `initInput(canvas, { onToggleOverlay: () => overlay.toggle() });`
New: same line, plus:
```js
const audio = new GameAudio();
window.addEventListener("pointerdown", () => audio.start());
window.addEventListener("keydown", (e) => {
    if (e.code === "KeyM" && !e.repeat) audio.toggleMute();
    audio.start();
});
```
Toggle runs before start, so M as first key starts muted. Listeners stay for the session. Repeat start only resumes.

3. Line area 245, after spells.update, before terrain.update.
Old: `spells.update(dt, rig.camera.position);`
New: same line, plus `audio.update(dt, character.speed01, character.surf);`
speed01 and surf are final for the frame here. Call sits before scene.render line 258 and writes WebAudio params only.

4. Line area 288, debug handle. Old list ends `overlay, terrain, sky, shadows, post, depthPass,`. New list adds `audio,` for console checks: SNOWFLOW.audio.toggleMute(), SNOWFLOW.audio.chime().

Zero edits: input.js, index.html, settings, shaders, materials, scene graph. Hint text for M waits for the UI step owner.

## Risks

- NaN dt: SNOWFLOW_NOTES dt rule. update clamps dt with Number.isFinite, range 0 to 0.1, fallback 0.016. Zero division by dt anywhere. speed01 and surf pass a clamp01 with finite check, NaN becomes 0. dt 0 under freezeTime holds bed levels. Audio state can never feed camera, controller, or uniforms. Read only inputs, write only audio params.
- Reserved WGSL words patch, filter, pass, sample: Step 10 adds zero WGSL and zero uniform names. JS locals avoid those four names anyway, so grep stays clean. Use windBand, rumbleLow, bedGain.
- Stock materials: zero Babylon materials, zero meshes, zero lights added. Black scene cause 3 stays untouched.
- warmUp: audio joins zero warmUp gates. Constructor runs before warmUp and touches zero GPU work. Context builds inside a gesture, long after loading.done in normal play. A failed context can never reject warmUp.
- Autoplay: context creation waits for pointerdown or keydown, inside the handler, zero await before resume. Rejection swallowed, next gesture retries. Keyboard first and touch both unlock.
- Levels unheard: master 0.32 plus compressor from old tree. Sub sine vanishes on laptop speakers, brown noise carries rumble there. One listen pass tunes constants.
- First gesture hitch: noise buffers build inside the handler. Small on desktop, possible tiny hitch on weak phones. Watch at gate, shrink buffers if felt.

## Screenshot gate criteria

- Build passes. node --check src/audio/gameAudio.js passes.
- Player POV shot before any click: sand terrain, character, sky match Step 9 gate shot. Silence, zero console errors.
- Player POV shot after click plus W downhill: same scene, track visible, camera follows. Wind audible, rises with speed. Surf raises rumble.
- Press M twice: mute and unmute, zero clicks, picture unchanged. Reload muted: stays muted, scene renders.
- Keyboard first reload, press W before click: audio unlocks, bed audible.
- Console: SNOWFLOW.audio.chime() plays one clean note. Esc unlock, click relock: beds continue, zero doubles.
- Any visual delta from Step 9 shot fails the gate. Audio changes zero pixels, so a delta means a stray edit rode along.

## Revert point

Last green commit before Step 10, recorded at land time, after Step 9 gate passes. Revert is one commit undo: delete src/audio/gameAudio.js, remove the 12 main.js lines. Zero data, zero assets, zero settings to unwind. Current tree Step 2 gate still pending per PROGRESS.md, so Step 10 waits its turn in sequence.
