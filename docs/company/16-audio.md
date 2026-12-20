# 16 Procedural Audio

Employee 16. Files touched: `src/game/audio.js` (new), this report. No other files edited.

## What shipped

`GameAudio` class, fully procedural WebAudio. Zero audio files. Every sound is synthesised from generated noise buffers, oscillators, filters, and gain envelopes.

Sound design:

- Wind bed: looped white noise through a bandpass filter, with a slow 0.07 Hz LFO wandering the filter centre for gusts. Level and brightness rise with speed. Airborne time opens the filter further and lifts the level.
- Worm rumble bed: looped brown noise through a 95 Hz lowpass, plus a 34 to 49 Hz sub sine for body weight. Strongest while ploughing through sand at speed. It falls to about 12 percent during a breach arc and returns on landing.
- `breach()`: bandpass whoosh sweeping 220 Hz up to 1650 Hz and back over about one second, a bright sand hiss on top, and a 72 to 34 Hz thump underneath.
- `land()`: 60 to 29 Hz thump with a low sand burst and a softer mid burst.
- `chime()`: spice pickup. Three partials per note. Successive pickups climb a D major pentatonic scale across six notes, then wrap.
- `ability()`: shorter, brighter whoosh sweeping 550 to 2500 Hz, with a faint 880 to 1318 Hz sine shimmer.
- Master chain: gain at 0.32 into a gentle compressor (threshold -18 dB, ratio 6) into the destination. Peaks stay tasteful.

## API

```js
import { GameAudio } from "./game/audio.js";

const audio = new GameAudio();
audio.start();                          // first user gesture, safe to repeat
audio.update(dt, speed01, airborne);    // every frame, dt seconds, speed01 0..1
audio.breach();                         // worm leaves the sand
audio.land();                           // worm touches down
audio.chime();                          // spice collected
audio.ability();                        // sand ability cast
const muted = audio.toggleMute();       // returns new muted boolean
audio.muted;                            // boolean property
audio.setMuted(true);                   // direct setter, returns muted boolean
```

Notes for wiring:

- `start()` creates the AudioContext and both continuous beds. Repeat calls only resume a suspended context. It returns true when audio is live, false when the browser lacks AudioContext.
- Every method is safe before `start()` and safe with no AudioContext present. Calls do nothing in those cases, so the frame loop needs no guards of its own.
- `toggleMute()` and `setMuted()` work before `start()`. The choice applies when the context is created. Mute ramps over about 30 ms, so toggling stays click free.
- `update()` clamps speed01 to 0..1, tolerates NaN inputs, and smooths speed and airborne state internally. Parameter moves use `setTargetAtTime`, so per frame calls stay smooth.
- One-shot nodes disconnect themselves on `onended`. The continuous beds allocate once in `start()`. Per frame allocation in `update()` is zero.
- COMPANY.md named `setMuted()` in the deliverable line. It ships alongside `toggleMute()`, so either wiring style works.

## Checks run

- `node --check src/game/audio.js` passed.
- Headless guard test in node, where `window` and AudioContext are absent: `start()` returned false twice, `update`, `breach`, `land`, `chime`, and `ability` ran without throwing, `toggleMute()` flipped and returned the boolean correctly, `setMuted()` returned the set value.
- Headless stub test with a fake AudioContext: `start()` returned true on first and repeat calls, 120 frames of `update()` across rising speed and an airborne stretch ran clean, edge inputs (NaN dt, NaN speed, speed above 1, negative speed) ran clean, all four one-shots plus eight chimes built their graphs without throwing.
- Grep for em dashes and for the banned phrasing pattern: clean.

## Risks

- Levels are set by reasoning about gain staging. Final balance needs one listen in a real browser after CEO wiring, ideally beside the breach camera shake and spray. Master level and each bed level sit in named constants and short formulas, so tuning is a one line edit each.
- The sub sine sits near 34 Hz at rest. Small laptop speakers will skip it. The brown noise rumble carries the effect on those speakers, so the mix still reads.
- Safari uses `webkitAudioContext`. The constructor lookup covers both names.

## Requests for CEO

- Wire in `src/main.js`: create one `GameAudio`, call `start()` on the first click or key press (the click to ride gesture fits), call `update(dt, controller.speed01, airborne)` per frame, fire `breach()` and `land()` on the controller airborne transitions, `chime()` on spice collect, `ability()` on ability cast, and `toggleMute()` on the M key from employee 10 input state.
