# R5X Dept C9: Worm Sound Design Notes

Scope: design note only. Procedural rumble and breach synth plan for the sandworm, grounded in the current `src/game/audio.js`, `src/worm/worm.js`, `src/character/controller.js`, and the wiring in `src/main.js`. No code changed. Zero audio files stays the rule. Every layer below is WebAudio synthesis from generated noise buffers, oscillators, filters, and gain envelopes.

## What exists today

Current `GameAudio` already covers the skeleton well:

- Master gain 0.32 into a gentle compressor (threshold -18, knee 18, ratio 6, attack 0.004, release 0.24).
- Wind bed: looped white noise through a bandpass, centre 300 Hz at rest rising with speed and arc height, plus a high hiss layer near top speed and a slow stereo wander.
- Rumble bed: looped brown noise (3 s buffer, integrated white noise, crossfaded loop) through a lowpass at 70 to 165 Hz, plus a sub sine at 34 to 49 Hz. Level scales with speed, falls to 12 percent while airborne, and swells after landing.
- Breach one-shot: bandpass whoosh sweeping 220 to 1650 to 480 Hz over about 1 s, a highpass sand hiss, and a sine thump dropping 72 to 34 Hz. Power scales with tracked speed.
- Land one-shot: thump dropping to 27 Hz, lowpass sand burst at 420 Hz, a brighter spray crest at 900 Hz, and a settling second thump 0.1 s later. Impact derives from speed and air time when the caller passes nothing.
- Per-frame `update(dt, speed01, airborne, breach01)` with exponential smoothing, so parameter moves stay click free. Wiring in `main.js` passes speed and airborne, fires breach on `input.breachPressed`, land on `character.landedPulse`, and leaves the optional `breach01` argument unused.

Verdict: keep this structure. The plan below deepens the worm voice inside it. Nothing here needs a new module, a sample library, or a render-path change.

## Design intent

Three feelings, in priority order:

1. **Mass under the feet.** The rider stands on a 63 m animal (15 m of head lead, 48 m of tail, back 1.2 m above the spine centre at the rider station). Sound should sell weight through the soles: low, slow, and always present while grounded.
2. **Sand as a material.** Grain, spray, and hiss sit on top of the mass. Sand sells speed and contact. Silence of grain sells air.
3. **The breach as one breath.** Launch, arc, and landing form a single gesture. Rumble leaves, wind takes over, rumble returns with interest. The player should feel the swap in their chest before they read it on screen.

Avoid: monster roars, musical stingers, and anything that reads as a creature vocalising at the player. This worm is geology that moves. Its voice is friction and displaced sand.

## Rumble bed: four layers

Split the current two-layer bed (brown noise plus sub sine) into four layers with separate jobs. Each layer gets its own gain node so the mix can move per state.

### Layer 1: body brown noise (exists, keep)

- Source: existing 3 s brown noise loop, lowpass 70 to 165 Hz by speed, Q 0.4.
- Job: the bulk. Audible on laptop speakers where the sub vanishes.
- Tuning: raise the floor slightly at rest (0.016 today) so a stationary worm still breathes under the rider. Cap the top so wind can win at full speed.

### Layer 2: sub sine (exists, keep, add slow drift)

- Source: existing sine, 34 Hz at rest, plus 15 Hz at full speed, minus 5 Hz at arc peak.
- Job: physical weight on headphones and desktop speakers. Felt more than heard.
- Addition: slow pitch drift of plus or minus 1.5 Hz on a 0.05 Hz LFO, so the tone never sits perfectly still and never beats against a room mode in one fixed spot.
- Safety: hard cap sub gain. Long sessions at high sub level fatigue ears and shake cheap speakers into distortion. The compressor already guards peaks; the cap guards the average.

### Layer 3: plate grind (new)

The hide is ring plates at 1.35 m pitch, and the body undulates with a travelling wave whose phase advances with ground speed. Plates sliding over sand should tick and scrape in time with that wave.

- Source: white noise loop through a narrow bandpass, centre sweeping 180 to 420 Hz with speed, Q around 2.5.
- Amplitude modulation: gate the layer with a sine LFO whose rate follows travel speed divided by ring pitch. At 13.5 m/s the plate rate is 10 Hz, which reads as a fast flutter. Cap the AM rate at 12 Hz and crossfade to steady noise above that, since faster gating turns into a buzz with pitch.
- Depth: shallow. Modulation depth 30 to 50 percent of layer gain. The ear should catch rhythm at low speed and texture at high speed.
- Carve load: `controller.carveLoad01` already exists for shaders. Feed it here too. A loaded carve digs the flank in, so grind gain rises with carve load and the band centre drops slightly, like a wider contact patch.
- Airborne: fade grind to zero faster than the brown layer. Grain contact ends the instant the body leaves the sand, while body mass lingers. Two different release times sell the separation.

### Layer 4: breath and throat (new, quiet)

The mouth sits 15 m ahead, opens wider with speed and breach lift (`mouth01` in `worm.js`, 0.62 plus speed and arc terms), and glows at the arc peak. A faint air layer from the head direction gives the worm a front.

- Source: white noise through a lowpass at 500 Hz, gain near zero at rest, rising with `mouth01` and speed.
- Pan: slight forward bias is impossible in plain stereo, so use level and brightness only. Keep it centred and quiet. It should register as air moving ahead, never as a hiss the player can point at.
- Breach peak: a soft swell synced to `mouthGlow` (0.12 base, 1.0 at arc peak) gives the open mouth one audible moment. Keep the swell under the wind layer so it colours the arc instead of competing with it.

### Rumble mix rules

- Grounded at speed: brown leads, grind second, sub under, breath faint.
- Grounded slow: grind rhythm leads, brown low, sub near rest pitch. Slow travel should feel like plates counting past.
- Airborne: grind out first, brown to 12 percent (current value), sub dips in pitch and level, wind and hiss carry the arc.
- Landing: current land swell (decay about 0.45 s) drives brown and sub back over the top, then settles. Add grind returning a beat later, 80 to 120 ms after touchdown, as plates re-engage. That small delay reads as the body taking weight in stages.

## Breach synth: three phases

Treat breach, arc, and land as one scored gesture with shared power. Power already derives from tracked speed (0.7 plus 0.55 times speed for breach; impact from speed and air time for land). Keep that, and let each phase hand its level to the next.

### Phase 1: launch (exists, add a pre-rumble)

- Add a 120 ms pre-rumble swell before the whoosh: brown layer gain bump and sub pitch dip, triggered on `input.breachPressed`. The controller launches on the same press, so the swell overlaps the first frames of lift and reads as the worm loading its body. Keep it short. A long wind-up would fight the input feel.
- Keep the current whoosh (220 to 1650 to 480 Hz bandpass, peak near 0.16 s) and thump (72 to 34 Hz). Consider tying whoosh peak time to power: faster launch, earlier and higher peak, since more sand leaves the ground sooner.
- Sand hiss on top stays. Add a falling grain tail: highpass noise with a slow decay of 0.8 s, level by power, for sand raining off the back after the body clears the dune.

### Phase 2: arc (exists in beds, wire the missing signal)

- Pass `character.breach01` into `audio.update`. The parameter exists, the controller maintains it, and `main.js` omits it today. With it, wind swell follows true arc height via `sin(pi * breach01)` instead of smoothed air time. One line in `main.js`, no audio change.
- At arc peak, drop rumble to its floor and let wind plus hiss peak together. The contrast is the thrill. Resist adding anything new at the peak beyond the throat swell above.
- On the way down, pre-open the rumble lowpass slightly before touchdown so the returning body sounds closer as it falls. A 100 ms anticipation ramp, driven by `breach01` past 0.85, makes the landing feel inevitable.

### Phase 3: landing (exists, stage the return)

- Keep the current stack: main thump to 27 Hz, lowpass sand burst, 900 Hz spray crest, settling second thump at 0.1 s.
- Add a low sand wash after the thud: brown noise burst through a 300 Hz lowpass, decay 0.6 s, level by impact. This is displaced sand settling around the body, and it bridges the one-shot back into the bed.
- Camera trauma already fires beside land in `main.js` (0.55). Keep audio and shake peaks aligned on the same frame. Offset peaks feel like two events.

## Ducking and headroom

- Duck wind by 15 to 25 percent for 150 ms at launch and landing peaks, so the thump owns the low end for a beat. Implement as a multiplier on the wind target level in `update`, decaying exponentially. No sidechain node needed.
- Duck grind under the chime. Spice pickups climb a pentatonic scale and deserve a clear top. A small, fast duck on grind and hiss (not brown, not sub) keeps the chime sweet without hollowing the body.
- Master stays 0.32 into the compressor. If the new layers push the compressor into constant gain reduction, lower layer gains first and raise master last. Pumping on every breach would flatten the gesture the design depends on.

## Spatial notes

- The rider hears the worm from on top of it. Centred, close, and dry is correct. Reverb would place the animal in a hall. Skip convolution entirely; open desert gives almost no reflections, and the dry mix already matches the visuals.
- Keep the existing slow wind pan wander (0.045 Hz, depth 0.22). Add a matching, smaller wander to grind (depth 0.08, opposite phase) so contact texture shifts gently side to side in a carve. Tie grind pan offset to `carve` sign as well: dig right, sound leans right. Small values only. The body is under the rider, so wide panning would break the fiction.
- Headphone check matters more than speaker check for pan moves. Keep every pan depth under 0.25.

## Signal list for the implementer

Already available, no new plumbing:

- `character.speed01`, `character.airborne`, `character.breach01`, `character.landedPulse`, `character.carve`, `character.carveLoad01` from the controller.
- `input.breachPressed`, `input.spellPressed`, mute edge flag from input.
- `worm.mouth01`, `worm.mouthGlow`, `worm.headPosition` from the worm, if the throat layer wants them.

Small additions inside `audio.js` only:

- Grind layer nodes (noise source, bandpass, AM gain, LFO, pan) built in `start()` beside the rumble bed.
- Throat layer nodes (noise source, lowpass, gain) built the same way.
- A duck multiplier and a grind return timer in the smoothed state block.
- `update` signature grows by optional fields only, following the existing `breach01` pattern, so callers can adopt signals one at a time. Suggested shape: `update(dt, speed01, airborne, breach01, carveLoad01, mouth01)`, every new argument optional and guarded with `Number.isFinite`.

## Build order

1. Wire `breach01` through `main.js`. One line, immediate arc accuracy.
2. Add plate grind with speed AM and carve load gain. This is the biggest identity win.
3. Add launch pre-rumble, grain rain tail, and landing sand wash.
4. Add throat breath layer tied to `mouth01`.
5. Add ducking (wind under thumps, grind under chime) and grind pan by carve.
6. One listening pass on desktop Chrome with headphones, then laptop speakers, then a phone. Tune constants only. Every level above is a reasoned starting point, and ears settle what arithmetic cannot.

Each step ships alone and rolls back alone. Steps 1 and 2 carry most of the value if time runs short.

## Acceptance checks

- `node --check src/game/audio.js` passes after each step.
- Ride slow in a straight line: plate rhythm audible, steady, no buzz.
- Carve hard at speed: grind rises and leans with the turn, wind stays on top.
- Breach at full speed: pre-rumble, whoosh, wind peak at arc top, staged landing, grind returns a beat after the thud.
- Breach at low speed: same gesture, smaller. Power scaling should be obvious.
- Spam breach on cooldown: no stacked whooshes, no compressor pumping, no clicks.
- Mute mid-arc, unmute after landing: clean ramps, beds at correct level on return.
- Laptop speakers: brown noise and grind carry the worm with sub inaudible. Phone speaker: grind and hiss survive, nothing distorts.
- Ten minute ride: no ear fatigue from sub or hiss. If either nags, cut that layer 20 percent and retest.

## Risks

- AM grind can turn musical at steady speeds, a faint pitched flutter. The 12 Hz cap and shallow depth guard against it. Randomising AM depth slightly per second breaks any remaining regularity.
- Sub plus brown plus thump can stack into mud on small speakers with bass boost. The compressor catches peaks. A gentle highpass at 25 Hz on the master chain would clear inaudible energy and buy headroom, at zero audible cost. Worth adding when the grind layer lands.
- Levels here are unheard. Treat every number as a first guess for the listening pass, same as the current file.
