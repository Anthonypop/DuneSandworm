# r8-011 Lash visibility: capture artefact first, contrast second

Employee 11, round 8. Topic: Spice Lash (ability 2, original Ribbon) barely visible in stills, tiny pale puff, cast twice. Sources read line by line: src/spells/ribbon.js (741 lines), src/spells/spellSystem.js dispatch and cast, src/core/input.js hold polling, src/spells/bending.js expDamp and transport, src/shaders/water.fragment.wgsl colour rows, SNOWFLOW_NOTES.md, PROGRESS.md, r7-021 to r7-030 spell notes.

## Verdict

Capture artefact, proven by the timing maths below. A real contrast weakness sits behind it and stays unjudged until one proper hold shot exists. Zero code change earns its place before that shot.

## Teach-back: original Ribbon mechanism

- Hold, never tap. input.js sets spellHeld2 true on Digit2 keydown and false on keyup. spellSystem.js _dispatch polls that flag every frame and calls holdRibbon. Keys 1, 3, 4, 5 fire on press. Key 2 alone needs a sustained hold.
- Console trap: spellSystem.cast(2) calls holdRibbon(true) once, then _dispatch polls input.spellHeld2 or debugRibbon on the next frame and releases at once. A scripted cast through cast(2) gives a one frame hold. debugRibbon = true is the console hold path.
- Aim: _driveTip puts the target at the right hand plus rig.forward times reach 2.5 m, plus a figure-eight in the camera right and up plane, plus 0.34 m lift. Amplitudes: sideways 1.70 plus 0.44 harmonic, vertical 0.92 plus 0.26 harmonic. Phase rate 2.55 rad/s, so one full eight takes about 2.5 s. Aim level or slightly up keeps the eight broadside to the viewer. Aim down steep and the ground clamp pins tipY at terrain plus 0.10 m, the section flattens to aspect 0.43, foam rises, and the stream drags pale across the sand.
- Spring: stiffness k 210, damping near critical, step h capped at 1/60 s. The tip tracks the eight closely. Mean tip speed from the Lissajous derivative: 4.37 m/s, median 4.34, p90 6.04.
- Spine: _commit lays one sample per STEP 0.20 m of tip travel. SAMPLES caps the ring at 46, so a full body spans about 9.2 m. Filling the ring takes about 2.1 s of hold at mean tip speed.
- Blend: expDamp rate 5.5 while held. Blend scales every radius and the alpha. Blend reaches 0.42 at 0.1 s, 0.67 at 0.2 s, 0.81 at 0.3 s, 0.94 at 0.5 s, near 1.0 at 1.0 s.
- Radius: RADIUS 0.205 m times profile smooth01(u/0.10) times (1-u)^1.05 times stretch clamp 0.55 to 1.35 times blend. Mid body at u 0.5 gives profile 0.48, radius near 0.08 m at stretch 0.8. The tail thins to nothing by design.
- Release: release() throws the head along rig.forward plus 0.18 lift, steer rate 5.5/s, thrust 62 decaying, speed cap THROW_SPEED 21 m/s. The file header warns plainly: a body flying away from the viewer foreshortens to a dot within half a second. Tail drain runs one sample per TAIL_LIFE 1.25 s divided by SAMPLES 46, about 27 ms per sample, and 3.9 ms per sample after splash at rate 7.0. Blend holds near 1 until throwT 1.5 s, then fades over 1.0 s.
- Colour: milkiness 0.14 at ribbon.js line 622, the clearest body of the five spells (sweep 0.48, bloom 0.42, vortex 0.88). Zero spell lights by design, ribbon.js lines 625 to 631. Step 6 amber rows live in water.fragment.wgsl: WATER_ABSORB vec3f(0.30, 1.05, 3.30), scatterTint amber, slushAlbedo vec3f(0.80, 0.53, 0.26), foamAlbedo vec3f(1.0, 0.66, 0.28). A thin clear amber tube over golden sand carries low contrast. r7 notes proposed milkiness 0.34. The live value stayed 0.14.

## Evidence: what a short cast looks like

Arithmetic from the constants above, mean tip speed 4.37 m/s:

| Hold time | Blend | Samples laid | Spine length | Drain time after release |
|---|---|---|---|---|
| 0.1 s | 0.42 | about 2 | 0.4 m | 0.06 s |
| 0.2 s | 0.67 | about 4 | 0.9 m | 0.12 s |
| 0.3 s | 0.81 | about 7 | 1.3 m | 0.18 s |
| 0.5 s | 0.94 | about 11 | 2.2 m | 0.30 s |
| 1.0 s | 1.00 | about 22 | 4.4 m | 0.59 s |
| 2.0 s | 1.00 | about 44 | 8.7 m | 1.19 s |

- A tap like the other four abilities gives 2 to 7 samples, a sub metre stub at partial blend, then a throw straight away from camera. _end fires once count drops under 3. The whole event ends inside half a second.
- The tiny pale puff matches the spray side effects: _burst sheds 70 droplets on release, _splash fans 280 to 470 droplets on ground contact, _shed emits 130 per second while held. Spray survives in a still after the body has drained or foreshortened. Pale fits foamAlbedo and spray colour over sand.
- Cast twice with the same short method repeats the same artefact. Two matching stills prove repeatability of method, and the method is the suspect variable.
- Defect test that would flip this verdict: a 2.5 s hold, aim level, shot taken while the key stays down, still showing a stub or a puff. That shot would prove a real break in trigger, strand acquire, or strand upload. No such shot exists yet.

## Smallest next diff proposal

Step zero, zero code: recapture with the gate protocol below. Judge contrast only from that shot.

Step one, only if the proper hold shot still reads pale against dunes: one numeric literal in one file.

- File: src/spells/ribbon.js line 622.
- Change: water.setParams(s, PROFILE_TUBE, 0.14, clamp01(this.blend * 1.3), n) becomes milkiness 0.34. Every other token stays byte identical.
- Why this knob: milkiness mixes opaque slush into the body at vMilk times 0.85 in water.fragment.wgsl and lifts scatter terms. It thickens the reading of the stream with zero geometry change, zero new identifiers, zero uniform changes. r7-021 already sized 0.34 and named the revert knob.
- Hold RADIUS 0.205, STEP, SAMPLES, blend rate, and throw values frozen. Radius or timing edits change the original feel and need their own step with motion shots.
- Adding a spell light stays out. The light pool holds four slots, five declarations already overflow it, and ribbon zero-light is an original design call. A light needs its own logic step.

## NaN guards

- Existing guards verified in ribbon.js: release normalises aim with Math.hypot(...) or 1. _writeStrand guards tangent length under 1e-5 with a fallback sample, then or 1. Degenerate segment check dl over 1e-5 skips transport, so a tip sitting on its newest sample stays safe. Section seed falls back to (1,0,0) under rl 1e-4. _retire drag divides only inside s2 over 0.001. _splash speed uses or 1. transport in bending.js carries the frame over when cross length s falls under 1e-7.
- dt path: h equals min(dt, 1/60), so dt 0 gives h 0 and the spring holds still. expDamp with dt 0 returns the current value. _retireOwed accumulates dt and per equals TAIL_LIFE divided by SAMPLES divided by rate, all constants, zero dt division. The controller dt guard from commit 4ebf2bc stays untouched.
- The milkiness literal adds zero division, zero damp calls, zero new identifiers. Reserved WGSL words stay clear since no shader file changes.

## Gate screenshot needed

Player POV in Anthony Chrome on the live link, desert palette, character centre frame:

1. Click to lock pointer. Aim level at the horizon, slight up tilt. Hold key 2 down for a full 2.5 to 3 s. Screenshot while the key stays down near the 2 s mark. Pass: a broad amber figure-eight stream, several metres long, clear separation from dunes, hand anchor legible.
2. Release key 2. Screenshot about 0.3 s after release. Pass: body arcs away on a curve, tail carries the swing, splash fan lands where the head meets sand.
3. Optional third shot at 0.3 s into a fresh hold, for the record: stub plus puff expected. This shot documents the artefact and closes the defect question.

Fail path: shot 1 shows a stub or puff after a true 2.5 s hold. Then inspect trigger, water.acquire strand slot, and _writeStrand count before any colour talk. Shot 1 shows a full stream reading pale: apply the milkiness literal, repeat shot 1 only.

## Risks

- Milkiness 0.34 may read muddy over golden sand, the r7 warning. One line revert restores 0.14.
- A longer hold near a dune face can clip the eight into the slope and flatten the lower lobe. Gate on open ground with clear sky behind the stream where possible.
- Screenshot timing by hand adds variance. The while-held shot removes release timing from the judgement.
- Touch or console casting paths can still produce one frame holds. Gate evidence counts only from a real key hold or debugRibbon held true.

## Revert point

Step 6 commit 5040c4a, gate passed Dec 20 19:19 to 19:22 HKT per round 8 brief, with Step 4a c0f3038 and Step 5 eb53fd1 beneath it. The proposed literal reverts alone by restoring 0.14. Zero state migration, zero save data touched.
