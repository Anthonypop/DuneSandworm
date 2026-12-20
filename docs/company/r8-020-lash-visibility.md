# r8-020 Lash visibility: capture artefact plus palette defect

Verdict: mixed. Tiny size in the gate stills fits short hold timing. Pale read against sand is a real Step 6 palette defect. One literal fixes the second part. Hold protocol fixes the first part. Edit no source in this note.

Gate context: Steps 4a, 5, 6 PASSED Dec 20 19:19-19:22 HKT. Surge, Blow, Shards, Devil read amber. Lash cast twice, barely visible, tiny pale puff. Step 4b scarf gate runs apart from this slice.

## Teach-back of original Ribbon

Read line by line: src/spells/ribbon.js whole file, spellSystem.js dispatch, input.js key poll, bending.js expDamp, water.fragment.wgsl shading, SNOWFLOW_NOTES.md, PROGRESS.md, r7-021 to r7-030 spell notes.

- Key 2 is a hold. input.js:100 sets spellHeld2 true on Digit2 down, input.js:106 clears it on key up. spellSystem.js:199 polls holdRibbon every frame. holdRibbon at spellSystem.js:263 calls ribbon.trigger on the down edge and ribbon.release on the up edge. Every other key fires once per press. Lash alone needs the key kept down.
- Aim: _driveTip at ribbon.js:245 puts the target at hand plus camera forward times reach 2.5 m at ribbon.js:280, plus a figure-eight in camera right and up. Phase rate 2.55 rad/s at ribbon.js:253 gives one full eight in about 2.46 s. Side swing reaches 1.70 plus 0.44 m. Height swing reaches 0.92 plus 0.26 m, lifted 0.34 m. A spring with k 210 pulls the tip after the target. Ground clamp keeps the tip 0.10 m over terrain.
- Body: the spine records where the tip has been. SAMPLES 46 at ribbon.js:26, STEP 0.20 m at ribbon.js:28, so a full spine spans near 9 m of tip travel. Samples commit only after 0.20 m of tip move. Radius peaks near the head: RADIUS 0.205 m at ribbon.js:52, profile peak near 0.90 of that, taper runs to zero at the tail. Half the spine sits under 0.10 m radius. Section aspect 1.55 at ribbon.js:68 gives a broad face and a thin edge as twist rolls.
- Grow-in: blend eases toward 1 at rate 5.5 per s while held, ribbon.js:221. Blend scales radius at ribbon.js:592 and alpha at ribbon.js:622. Blend values: 0.24 at 0.05 s, 0.42 at 0.10 s, 0.67 at 0.20 s, 0.89 at 0.40 s, 0.96 at 0.60 s. A tap or a 0.2 s press shows a short thin stub by design.
- Release throws the body. release at ribbon.js:146 aims the head along camera forward plus 0.18 up, steers at 5.5 per s, thrust builds toward THROW_SPEED 21 m/s at ribbon.js:40. The body flies away from the camera and foreshortens fast. Tail drain runs TAIL_LIFE 1.25 s across 46 samples at ribbon.js:30 and ribbon.js:419, faster after splash. A still taken after key up catches a shrinking end-on body.
- Shading: milkiness 0.14 at ribbon.js:622 is the lowest of the four water spells. Sweep holds 0.48, Blow 0.42, Devil 0.88. Lash also declares zero spell lights by design, ribbon.js comment near line 625. Sun and sky carry the whole read.
- Water shader terms at milkiness 0.14: slush mix 0.14 times 0.85 equals 0.119 at water.fragment.wgsl:250. Scatter gain 0.55 plus 1.3 times 0.14 equals 0.732 at line 228. Sky reflection keeps factor 1 minus 0.14 times 0.88 equals 0.877 at line 290. Alpha milk term equals 0.126 at line 347, face-on alpha near 0.77. Clear body plus strong sky reflection gives a pale body.
- Absorption path scales with radius, water.fragment.wgsl:179. At radius 0.10 m face-on, path 0.125, transmit red 0.963, green 0.877, blue 0.662. Thin parts stay pale amber. At radius 0.20 m grazing, path 0.63, transmit red 0.828, green 0.516, blue 0.125. Deep amber lives only at the fat head edge.
- Step 6 changed hue and kept milkiness 0.14. r7 spell notes proposed 0.14 to 0.34. The shipped tree still reads 0.14 at ribbon.js:622. Original blue over white snow had hue contrast for free. Amber slush vec3f(0.80, 0.53, 0.26) and foam vec3f(1.0, 0.66, 0.28) sit close to golden sand hue. Contrast now has to come from opacity and scatter. Lash has the least of both.

## Defect or capture artefact

- Size: capture artefact, likely. Two casts with tiny puff match tap timing, early still timing, or post-release still timing. Code needs near 0.6 s of hold for full blend and near 2.5 s for one full figure-eight. Gate notes record cast count. Hold length went unrecorded.
- Pale read: defect proven from values. Lowest milkiness, zero lights, thin radius, pale thin-part transmit, strong sky reflection, sand-close hue. Other spells read amber in the same gate because each one carries higher milkiness or a light or a fat body. Lash carries none of those three.
- Aim adds risk. Aim low and the tip skims ground, section flattens at ribbon.js:599, body hugs sand colour ground. Aim high and the body crosses pale sky with sky reflection on top. Mid aim across a shadowed dune face gives the best read.

## Exact smallest next diff

One file, one literal, zero new identifiers, zero logic change.

File: src/spells/ribbon.js line 622.

Old: water.setParams(s, PROFILE_TUBE, 0.14, clamp01(this.blend * 1.3), n);
New: water.setParams(s, PROFILE_TUBE, 0.34, clamp01(this.blend * 1.3), n);

Effect at 0.34: slush mix 0.119 to 0.289. Scatter gain 0.732 to 0.992, up 36 percent. Sky reflection keep factor 0.877 to 0.701. Alpha milk term 0.126 to 0.306. Body turns opaque spice stream, wet edge stays through remaining reflection.

Freeze in this slice: RADIUS 0.205, blend rate 5.5, reach 2.5, phase 2.55, THROW_SPEED 21, WATER_ABSORB, slush and foam colours, exposure 0.105, sun values. Radius growth stays a later slice, judged only after a timed hold shot at 0.34. Escalation candidate for that later slice: RADIUS 0.205 to 0.24, own commit, own gate.

Order of work: control shot first on current build with timed hold, then the one line, then the same shot again. Control shot separates timing from palette with evidence.

## NaN guards

- This diff touches zero dt code, zero division, zero damp calls. A literal swap carries zero NaN risk.
- Keep existing guards frozen. release normalise uses length or 1 near ribbon.js:160. _writeStrand guards tangent length at ribbon.js:530 and segment length over 1e-5 before division near ribbon.js:555. transport in bending.js guards near-zero axis and final length or 1.
- expDamp with dt 0 returns current value, safe. dt NaN would poison blend forever, per SNOWFLOW_NOTES dt rules. Main loop dt guard from commit 4ebf2bc stays untouched.
- Milkiness 0.34 stays far over the 0.002 slush branch threshold at water.fragment.wgsl:242. Branch behaviour stays identical. Zero shader edit, zero warmUp change, zero uniform change.

## Gate screenshots needed

Player POV in Anthony Chrome, live build, flat open sand, mid aim across a dune face, character in frame.

1. Control, current build: hold Digit2 for a full 2 s, shot at 1.5 s into the hold with key still down. Expect a figure-eight stream near 3.4 m wide. Tiny puff here upgrades size to a real defect.
2. Same pose after the one line: hold 2 s, shot at 1.5 s, key still down. Pass read: opaque amber stream, broad face visible, clear split from sand, pale edge only at thin tail.
3. Release shot: let go after the 2 s hold, shot near 0.3 s after release. Pass read: body arcs away, tail bend visible, splash lands clean.
4. Tap shot: quick tap, shot at once. Small puff here is expected behaviour, recorded as such.
5. Console clean, zero shader errors, first cast smooth. Terrain, character, scarf, trench match the 19:19-19:22 green shots.

## Risks

- Muddy read: milkiness lift over golden sand can go flat brown. Trim path: 0.34 down to 0.26, one line, fresh shot.
- Clipping: scatter gain up 36 percent plus foam vec3f(1.0, 0.66, 0.28) can push the head toward pale gold at frozen exposure. Blow core already sits nearest clipping. Judge Lash head against Blow core in the same session.
- Wet look loss: reflection keep factor falls to 0.701. Stream may read dry sand rope. That read suits spice. Judge from shot 2.
- Hue camouflage may survive opacity. Next lever after this slice is radius, then slush hue. One lever per gate.
- Hold confusion may survive every visual fix. Hint text naming hold behaviour belongs to a UI slice. Flag for CEO, keep out of this diff.

## Revert point

Step 6 commit 5040c4a per PROGRESS.md, plus the gated Step 4b head recorded at push time. Revert means ribbon.js line 622 back to 0.14. One line, zero state migration, zero save data. Whole-tree revert target stays the last green head before this slice.
