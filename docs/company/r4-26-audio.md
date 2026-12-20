# R4 Employee 26: Audio (Step 3h)

Design only. No code edits in this round. Owner of step 3h in COMPANY.md: added module, mute safe, gate is the step 3h screenshot, revert point is last green.

## Line by line map of the relevant clean tree

- `src/main.js` (298 lines): boot builds engine, scene, sky, shadows, terrain, character, figure, spray, contact, wake, spells, post, overlay, then `initInput(canvas, { onToggleOverlay })`, then warm-up frames, then `engine.runRenderLoop`. Frame order: `pollInput()`, `character.update(dt, rig)`, figure, contact, rig, post, sky, shadows, `spells.update(dt, ...)`, terrain, wake, spray, `scene.render()`, overlay, `endFrame()`. `dt` is clamped to 100 ms and zeroed by `S.freezeTime`. A debug handle lands on `globalThis.SNOWFLOW` after the loop starts.
- `src/core/input.js` (155 lines): one mutable `input` struct, polled per frame, zero events into game code. Canvas click requests pointer lock. RMB sets `input.surf`. Keys 1 to 5 set `input.spellPressed` on keydown, key 2 also holds `input.spellHeld2`. F1 and Backquote toggle the overlay. `endFrame()` clears `spellPressed`, look, and zoom. Pointer lock loss and window blur drop held state. No mute key exists. KeyM is free.
- `src/character/controller.js`: signals ready for audio today are `speed01` (normalised against surf max, comment already says "for FOV/wind"), `surf` (eased 0 to 1 blend), `surfActive` (RMB held), `streak01`, `lean`, `carve`, plus gait fields `footfall` (true for exactly one frame per plant), `footIndex`, and `footImpact` (0 to 1). There is no airborne state and no jump. Position snaps to ground height every frame.
- `src/spells/spellSystem.js`: `_dispatch()` reads `input.spellPressed` inside `spells.update()` and calls `cast(key)` for keys 1, 3, 4, 5. Key 2 is a held ribbon through `holdRibbon(input.spellHeld2)`. `spellPressed` stays set until `endFrame()`, so main can read the same edge in the same frame with zero spell file edits.
- `index.html`: hint line reads "click to look, wasd to move, f1 for settings". Step 3a owns title and HUD text, so any hint change needs CEO sequencing with employee 22.
- Audio today: zero references in `src/` and `index.html`. The clean tree is silent. Any audio failure must keep it that way rather than break render.

## Old tree notes carried forward

Source: `~/workspace/DuneSandworm/docs/company/16-audio.md` plus `src/game/audio.js` (610 lines) in the broken tree. Proven parts worth porting: fully procedural WebAudio, zero audio files, wind bed from looped noise through a wandering bandpass, brown noise rumble bed with a sub sine, one-shot whoosh, thump, chime, and ability recipes, master gain 0.32 into a gentle compressor, every method safe before `start()` and safe with no AudioContext, mute ramp near 30 ms, NaN tolerant `update()`, zero per frame allocation, one-shot nodes disconnect on `onended`. Headless guard tests and fake context tests passed there.

What changes for the clean tree: the old API assumed worm airborne arcs, spice pickups, and a `src/game/` folder. The clean tree has none of those yet. Worm body is step 3e, riding is 3f, spice is 3g, audio is 3h, so by 3h those signals may exist. The design below wires only signals present today and leaves dormant hooks for 3e to 3g, so step 3h stays landable even if an earlier step slips.

## Added module design

One new file: `src/audio/gameAudio.js`. A fresh `src/audio/` folder keeps the added module visible in review and avoids reviving the old tree `src/game/` path, which COMPANY.md flags as a leftover in the GitHub repo. No other new files. No new dependencies. No audio assets.

Export shape, one class, mirroring the old proven API:

```js
export class GameAudio {
    constructor()              // reads stored mute choice, creates nothing
    start()                    // first user gesture; safe to repeat; returns live boolean
    update(dt, state)          // per frame; state = { speed01, surf, streak01, footfall, footImpact, spellPressed, spellHeld2 }
    setWorm(level01)           // dormant hook for step 3e and 3f; default 0
    breach()                   // dormant hook for step 3f riding arcs
    land()                     // dormant hook for step 3f
    chime()                    // dormant hook for step 3g spice pickup
    ability(key)               // spell cast one-shot, key 1..5 picks the variant
    toggleMute()               // returns new muted boolean; works before start()
    setMuted(muted)            // returns muted boolean; works before start()
    get muted()                // boolean
    dispose()                  // closes context, removes listeners; for tests and teardown
}
```

Sound design, all synthesised:

- Wind bed: looped white noise, bandpass filter, slow LFO wandering the centre for gusts. Level and brightness rise with `speed01`. Always present at a low floor once started, so the desert never sounds dead at standstill.
- Sand surf bed: looped noise through a lower bandpass plus brown noise rumble. Level follows `surf * speed01`, brightness follows `streak01`. This carries the surf wake and trench feel from step 3c. At walk speed it fades to near zero.
- Worm rumble bed: brown noise through a 95 Hz lowpass plus a 34 to 49 Hz sub sine, level set by `setWorm()`. Ships silent at level 0 in step 3h. Step 3e or 3f raises it with worm proximity or riding state through the same setter, zero audio file edits needed then.
- Footfall: short soft sand scuff, filtered noise burst near 120 ms, gain scaled by `footImpact`, slight random pitch per step, stereo pan alternating with `footIndex` when available. Fires from the `footfall` one frame flag inside `update()`. Rate is naturally gait limited.
- Surf enter and exit: gentle whoosh on `surfActive` edges, tracked inside the module from the `surf` blend crossing 0.5 upward and downward. Kept quieter than spell casts.
- Spell casts: `ability(key)` variants. Key 1 sweep: low wide whoosh. Key 2 ribbon: soft sustained shimmer while `spellHeld2` holds, started and released on edges inside `update()`, with a hard gain cap and a release ramp. Keys 3 and 4 placed casts: mid whoosh plus a short sine partial. Key 5 vortex: rising spiral sweep. One shared recipe with per key filter and pitch constants, following the old `ability()` shape.
- Dormant one-shots `breach()`, `land()`, `chime()`: ported recipes from the old module, called by nobody in step 3h. Chime keeps the pentatonic climb for spice pickups in 3g.
- Master chain: master gain 0.32 into a compressor (threshold -18 dB, ratio 6) into destination. Every bed and one-shot routes through the master, so mute is one ramp on one node.

Internal rules:

- Context creation is lazy. The constructor touches no audio APIs. `start()` looks up `window.AudioContext` then `window.webkitAudioContext`, builds beds once, and resumes a suspended context on repeat calls.
- Every public method guards on a live context and returns quietly without one. The frame loop needs zero guards of its own.
- `update()` clamps every 0 to 1 input, treats NaN as 0, smooths speed and surf internally, and moves parameters with `setTargetAtTime`. Zero allocation per frame: the state object is read, never stored or copied.
- `dt` of 0 under `S.freezeTime` holds current levels. Beds keep breathing at frozen speed, which matches the frozen picture. CEO may prefer a fade under freeze; one constant decides it at tuning time.
- One-shot voices cap at a small pool count, oldest voice stolen, so spell spam stays clean.

## Mute safe design

Mute safety is the step requirement, so it gets four layers:

1. Silence before gesture: no context exists until the first pointer down or key down reaches `start()`. Autoplay policy is satisfied by construction, and a page load alone can never make sound.
2. Mute before start: `toggleMute()` and `setMuted()` work with no context. The choice applies at creation time, so pressing M as the very first key starts the game already muted.
3. Click free toggling: mute ramps master gain over about 30 ms with `setTargetAtTime`. Unmute ramps back to 0.32 the same way. No zipper noise, no pops.
4. Remembered choice: mute state persists in `localStorage` under one key, read in the constructor, written on toggle, both wrapped in try and catch so private mode or blocked storage degrades to session only mute. A returning muted player stays muted.

Extra safety rails:

- Tab hidden: `visibilitychange` suspends the context. Tab visible resumes it only when audio had started. Sound never plays from a background tab.
- Pointer lock loss keeps audio running. The player clicked away to read settings; wind continuing at low level is fine, and the overlay toggle already works unlocked. CEO can flip this call at the gate listen.
- Failure isolation: `start()` wraps context creation in try and catch and returns false on any failure. Audio can fail silent; render never sees an exception from this module.
- Volume ceiling: master 0.32 plus compressor. Headphone safe at default system volume by the old gain staging, final check at the gate listen.

## Integration diff (proposed, step 3h)

Two files touched. `src/audio/gameAudio.js` added, `src/main.js` gains about ten lines. `src/core/input.js` stays untouched: main owns the M key and gesture listeners directly, which keeps employee 4 territory frozen and the diff reviewable in one place.

In `src/main.js`, after the overlay and `initInput` lines:

```js
import { GameAudio } from "./audio/gameAudio.js";
// ...
const audio = new GameAudio();
const startAudio = () => audio.start();
window.addEventListener("pointerdown", startAudio);
window.addEventListener("keydown", (e) => {
    if (e.code === "KeyM" && !e.repeat) audio.toggleMute();
    startAudio();
});
```

Order inside the key handler matters: toggle first, then start, so M as first key creates the context already muted. Repeat `start()` calls only resume, so the listeners can stay installed for the whole session. That also covers the browser suspending the context after a long tab hide: the next click or key revives it.

In the frame loop, one call after `character.update(dt, rig)` and before `endFrame()`, placed right after `spells.update(dt, rig.camera.position)` so spell edges and character state are both final for the frame:

```js
audio.update(dt, {
    speed01: character.speed01,
    surf: character.surf,
    streak01: character.streak01,
    footfall: character.footfall,
    footImpact: character.footImpact,
    spellPressed: input.spellPressed,
    spellHeld2: input.spellHeld2,
});
```

The object literal allocates once per frame. To honour the zero allocation house style in input.js, hoist one module scope `_audioState` object beside `_vel` and assign fields each frame. Either shape works; the hoisted version matches local convention and costs three extra lines.

Debug handle: add `audio` to the `globalThis.SNOWFLOW` object, one word, so the console can run `SNOWFLOW.audio.toggleMute()` and `SNOWFLOW.audio.chime()` during the gate listen.

Hint text: adding "m for sound" to the `#hint` line in `index.html` is a one line text change. Step 3a owns that surface, so CEO either folds the hint into 3a copy ahead of time or approves the single line inside 3h. Audio works either way; discoverability is the only stake.

Dormant hook wiring, later steps, zero audio edits: step 3e or 3f calls `audio.setWorm(level)` per frame and `audio.breach()` plus `audio.land()` on riding arc edges. Step 3g calls `audio.chime()` on spice collect. Each lands inside its own step diff.

## Gate checks for step 3h

- `node --check src/audio/gameAudio.js` passes.
- Headless guard test in node with no `window`: every method runs, `start()` returns false, mute toggles flip and return correctly.
- Fake AudioContext stub test: start, 120 update frames across walk, surf, footfalls, all five spell keys, ribbon hold and release, mute before start, mute after start, NaN and out of range inputs, all clean.
- `npm run build` passes. Parent screenshot in Anthony Chrome shows the scene rendering and character moving, same as every gate. Audio adds no visual change, so the shot proves no regression.
- Gate listen in Anthony Chrome: click to lock, wind present, surf raises sand bed, footsteps soft, spells distinct, M mutes and unmutes click free, reload with mute on stays muted, tab switch silences and returns.
- Diff guard: one added file, main.js diff near ten lines, LICENSE untouched, no settings values changed.

## Risks

- Levels come from old tree gain staging and reasoning. Final balance needs the gate listen beside wake spray and spell visuals. Master, wind, surf, and rumble levels sit in named constants for one line tuning.
- Sub sine near 34 Hz vanishes on small laptop speakers. Brown noise rumble carries the effect there, same as the old design.
- Ribbon hold shimmer is the one sustained voice. A stuck hold after pointer lock loss would drone. Mitigation: `update()` releases it whenever `spellHeld2` reads false, and input.js already clears `spellHeld2` on lock loss and blur.
- localStorage may hold a stale mute from an earlier session and confuse a first listen. The gate listen checklist covers reload behaviour explicitly, and M fixes it in one press.

## Requests for CEO

- Approve `src/audio/gameAudio.js` as the added module path, or name `src/core/audio.js` instead. Either is one file; the folder choice is the only fork.
- Decide the hint line owner: fold "m for sound" into step 3a copy, or approve the one line inside step 3h.
- Confirm pointer lock loss keeps wind playing, or call for a fade on unlock at tuning time.
