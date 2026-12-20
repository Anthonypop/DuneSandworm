# R2 Employee 16: Procedural Audio

Mission: wind and worm rumble track speed and breach state, landing thud, spice chime polish, mute reliable.

Files touched: src/game/audio.js, docs/company/r2-16-audio.md. Zero audio files added. Every sound stays synthesised at runtime.

## API

Stable. start(), update(dt, speed01, airborne), breach(), land(), chime(), ability(), toggleMute(), setMuted(), muted all keep their Round 1 signatures and behaviour. Two optional parameters were added at the end of existing calls:

- update(dt, speed01, airborne, breach01): breach01 is 0 at launch and 1 at touchdown. Wind swell follows true arc height when passed. Smoothed air time stands in when omitted.
- land(intensity): intensity is 0..1. Impact derives from tracked speed and air time when omitted, so the current caller gets weighted landings with zero changes.

## Exact changes

Wind tracks speed and breach state:
- New high hiss layer (bandpass noise near 2400 to 5200 Hz, separate loop offset). Level follows speed cubed territory plus arc height, so grain rush arrives near top speed and through the breach peak.
- Wind band Q tightens with speed (0.55 to 1.4) for a faint whistle edge at full pace.
- Gust LFO depth now scales with speed (45 Hz calm to 305 Hz at pace). Round 1 held a fixed 90 Hz.
- Slow stereo wander on the wind bed where createStereoPanner exists, guarded for older engines.
- Acceleration gust term: boosting lifts wind level and filter centre, braking lets the rush fall.
- Arc height term uses sin(pi * breach01) when breach01 is passed, opening the filter by up to 420 Hz extra at the peak.

Rumble tracks speed and breach state:
- Rumble lowpass centre now tracks speed (70 Hz slow to 165 Hz fast) plus a landing swell bump. Round 1 held a fixed 95 Hz.
- Sub sine pitch climbs with speed and dips 5 Hz at the arc peak.
- Rumble still thins to 12 percent through the air and returns on landing, now with a swell multiplier up to 1.9x decaying over roughly half a second.

Landing thud:
- Impact derives from smoothed speed plus tracked air time. Thud depth, length, sand burst level and burst length all scale with impact.
- Added a quieter settling thump 0.1 s after the main thud, the worm body taking the weight.
- land() snaps smoothed air state down so rumble weight returns with the thud. First harness run caught the swell fighting slow air decay; this fix came from that failure.
- breach() whoosh, hiss and thump scale with launch speed (0.7x slow hop to 1.25x full pace).

Spice chime polish:
- Quick pickups climb the D major pentatonic scale as before. A quiet gap over 2.5 s resets the climb to the root note.
- Added a warm octave below the main note. Steps 4 and higher gain a faint sparkle partial at 3x frequency.
- Pickups faster than 90 ms apart play at 70 percent level so rapid stacks stay sweet.

Mute reliability:
- Mute ramp anchors at the live gain value, cancels scheduled values, then linear ramps over 40 ms. Fast repeated toggles always land on the latest target with zero zipper clicks.
- Unmuting also resumes a paused context. Resume handles both "suspended" and "interrupted" states and swallows promise rejections, so a blocked resume retries quietly on the next gesture.
- Mute before start() still opens silent. Speed, air and swell tracking now run before start() too, so beds open at the right level on the first audible frame.
- A failed start() closes the half built context, giving a later start() a clean retry.

Guarded behaviour: every method stays safe with zero AudioContext and safe before start(). All graph work sits inside try/catch. Per frame cost is a handful of setTargetAtTime calls on prebuilt nodes, zero allocation in update().

## Checks run

- node --check src/game/audio.js: pass.
- Mock AudioContext harness in node (throwaway file in /tmp): all assertions pass. Evidence values: wind gain 0.012 at rest to 0.164 at full speed, rumble gain 0.016 to 0.121, wind filter peak 2172 Hz mid arc, rumble thins below 30 percent in air, landing swell above 0.8 after a 1 s arc at full speed, chime climb reaches step 3 on quick pickups and resets after a quiet gap, mute before start opens at gain 0, ten fast toggles land exactly on master level 0.32, missing AudioContext path returns false from start() with every other call safe.
- Grep for em dashes and banned phrasing in audio.js: clean.
- Listening check still needs Anthony desktop Chrome. Levels are reasoned from Round 1 values plus modest additions; the compressor ceiling stayed unchanged.

## Request for CEO

Optional one line wiring in src/main.js for true arc tracking:
audio.update(dt, character.speed01, character.airborne, character.breach01);
Audio works fully without it. The line only sharpens wind swell timing through the breach peak.

## Risks

- Hiss layer adds one looped noise source and one filter. Cost stays trivial on any preset.
- Stereo wander depth is 0.22 pan. Subtle by design; raise panDepth in _buildWind if Anthony wants wider movement after a listen.
