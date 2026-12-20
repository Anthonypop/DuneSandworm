# R6 orig-08: Step 10 procedural audio

Verdict: approve as one added file plus about ten lines in main.js. Zero render path change.

## Teach-back: original code

- Original Snow Flow has zero audio. Grep of snowflow-reference src and index.html finds no AudioContext, no sound module, no audio files. Audio is a pure addition.
- Boot in src/main.js: build scene systems, initInput at line 166, warmUp block lines 173 to 196, runRenderLoop line 207, loading.done line 285. World runs before click. Click only takes pointer lock.
- Input in src/core/input.js: one mutable struct, systems poll it, zero events into game code. Canvas click lines 46 to 48 requests pointer lock. Keys 1 to 5 set spellPressed line 99. endFrame lines 146 to 151 clears spellPressed. KeyM is free.
- Frame order: pollInput line 215, character.update line 222, spells.update line 245, scene.render line 258, endFrame line 282.
- Ready signals: character.speed01 (controller.js line 55, comment says for FOV/wind, set line 140), surf line 58, streak01 line 83, footfall line 96, footImpact line 102. No airborne flag exists yet. Worm, breach, spice signals arrive in earlier steps. Audio hooks those only when they land.
- Prior notes r4-26-audio.md and r5-16-audio.md agree: old tree GameAudio was fully procedural, guarded, file free, and cleared of the black scene. Reuse that design. Apply r5-16 fixes: multi gesture unlock, one-shots gated on running state.

## Exact proposed small diff

New file src/audio/gameAudio.js, one class GameAudio. Methods: constructor, start, update(dt, state), setWorm(level01), breach, land, chime, ability(key), toggleMute, setMuted, muted, dispose.

- Wind bed: looped white noise, bandpass, slow LFO gust wander. Level and brightness rise with speed01. Low floor at standstill.
- Rumble bed: looped brown noise, lowpass 70 to 165 Hz, sub sine 34 to 49 Hz. Level follows surf times speed01 plus setWorm level. Ships with worm level 0.
- Chime: pentatonic sine partials, one-shot, for spice pickup. Dormant until spice step wires it. Breach and land one-shots dormant the same way.
- Master gain 0.32 into compressor, threshold -18 dB, ratio 6. All beds and one-shots route through master. Mute is one 30 ms ramp on master.
- Constructor creates nothing. start() creates context inside the gesture, checks AudioContext then webkitAudioContext, try/catch, returns false on failure. Repeat start() only resumes.
- update() clamps inputs 0 to 1, treats NaN as 0, smooths with setTargetAtTime, zero allocation. One-shots check ctx.state equals running before scheduling. One-shot nodes disconnect on onended.
- Mute before start applies at creation. Mute choice persists in localStorage, read and write wrapped in try/catch. visibilitychange suspends on hide, resumes on show only after start.

src/main.js, three edit areas:

1. Line 21 area. Old: `import { initInput, pollInput, endFrame, input } from "./core/input.js";` New: same line plus `import { GameAudio } from "./audio/gameAudio.js";`
2. Line 166 area, after initInput, before warmUp. Old: nothing. New:
   `const audio = new GameAudio();`
   `window.addEventListener("pointerdown", () => audio.start());`
   `window.addEventListener("keydown", (e) => { if (e.code === "KeyM" && !e.repeat) audio.toggleMute(); audio.start(); });`
   Toggle runs before start, so M as first key opens silent. Keydown unlock covers keyboard first play. Pointerdown covers click and touch.
3. Line 245 area, after spells.update, before scene.render line 258. Old: nothing. New: one hoisted `_audioState` object filled each frame, then `audio.update(dt, _audioState);` Fields: speed01, surf, streak01, footfall, footImpact, spellPressed, spellHeld2. Plus `audio` added to globalThis.SNOWFLOW object line 288 area.

Files untouched: input.js, index.html, all shaders, all materials, settings.js. Hint text change waits for UI step owner.

## Risks

- NaN dt: main.js line 212 sets dt 0 under freezeTime. Audio update must hold levels at dt 0 and treat NaN dt as 0. Audio reads dt only. Audio writes nothing back into character, camera, or dt. A NaN inside audio stays inside gain values, guarded by clamp and finite checks.
- Reserved WGSL words patch, filter, pass, sample: audio adds zero WGSL and zero identifiers in shaders. JS variable names like filter stay in JS scope. Keep them out of shader strings entirely.
- Stock materials: audio adds zero materials, zero meshes, zero lights. StandardMaterial trap from SNOWFLOW_NOTES.md stays out of this step.
- warmUp: audio joins zero warmUp calls. Context creation waits for gesture, after loading.done. Warm-up frames stay silent and unchanged.
- Autoplay: context created before gesture starts suspended. Gesture start plus idempotent retry on every pointerdown and keydown covers strict browsers. resume() rejection gets swallowed.
- One-shot burst: currentTime freezes while suspended. Gate one-shots on running state, per r5-16.
- Levels unheard: master 0.32 and bed gains come from old tree reasoning. Gate listen settles balance. Constants sit at top of file for one line tuning.
- Sub sine near 34 Hz vanishes on laptop speakers. Brown noise rumble carries the effect there.
- Ribbon hold drone: release shimmer whenever spellHeld2 reads false. Input already clears spellHeld2 on lock loss and blur.

## Screenshot gate criteria

- node --check src/audio/gameAudio.js passes. npm run build passes.
- Player POV screenshot in Anthony Chrome matches prior green step: terrain, character, HUD all render. Audio changes zero pixels. Any visual delta fails the gate.
- Shot before click: scene renders, silence, zero console errors.
- Click once: pointer locks, wind bed fades in. Ride fast: wind brightens, rumble rises with surf.
- M twice: mute and unmute, zero clicks or zipper noise. Reload with mute on: stays muted.
- Keyboard first reload: press W before click, audio unlocks from key press.
- Esc, click relock: audio keeps running, single beds, zero graph restart.
- Tab switch: silence while hidden, sound returns on show.

## Revert point

Last green before Step 10, per SNOWFLOW_NOTES.md step log. Revert removes src/audio/gameAudio.js plus the three main.js edit areas. One commit for the step, own push, own gate. Local git log in this tree shows only Init, so CEO confirms the green hash before the step starts.
