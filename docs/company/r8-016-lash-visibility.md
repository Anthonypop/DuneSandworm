# r8-016 Lash visibility: capture artefact first, contrast second

Verdict: defect unproven. The stills most likely caught a tap or a release. A real contrast weakness sits behind that, and one numeric literal fixes it if a proper hold shot still reads faint.

## Teach-back of original mechanism

Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-021-6-spells.md, src/spells/ribbon.js line by line, src/spells/spellSystem.js dispatch, src/core/input.js, src/spells/bending.js, src/shaders/water.fragment.wgsl.

- Ability 2 is a hold. input.js sets spellHeld2 on Digit2 keydown and clears it on keyup, blur, and pointer lock loss. spellSystem.js _dispatch polls that flag every frame and calls holdRibbon. Keydown triggers, keyup releases and throws. Every other ability fires on the press edge. A tap on 2 gives the Lash almost no life.
- While held, ribbon.js _driveTip springs the tip toward a figure-eight target 2.5 m along camera aim, reach plus Lissajous swing a up to about 2.1 m sideways and b up to about 1.2 m vertical. Phase rate is 2.55 rad/s, so one full figure-eight period takes about 2.46 s. Spring k is 210 with damping near critical, so the tip tracks closely and the spine carries the lag.
- The body is a record of tip history. Samples commit every 0.20 m of tip travel, ring holds 46 samples, full spine spans about 9.2 m. Radius peaks at RADIUS 0.205 m, profile tapers with pow(1-u, 1.05), stretch factor runs 0.55 to 1.35 from tip speed at commit time. Blend eases in at rate 5.5/s through expDamp, so blend reaches about 0.42 at 0.1 s, 0.67 at 0.2 s, 0.94 at 0.5 s. Radius and alpha both scale with blend.
- Release throws the head along camera forward plus 0.18 up, steer rate 5.5/s, speed cap 21 m/s. The file header warns plainly: a throw away from the viewer foreshortens to a dot within half a second. Tail drains over TAIL_LIFE 1.25 s, faster after splash. Release also fires a 70 droplet burst, and splash fires 280 plus droplets. A tiny pale puff in a still matches spray after the body has drained or flown end-on.
- Aim matters. The figure-eight sits in the camera right and up plane, broadside while held. After release the same body points at the horizon and reads end-on. A screenshot taken after keyup shows the weakest possible angle of this spell.
- Colour path: ribbon.js:622 calls setParams with milkiness 0.14, the lowest of all five spells. Sweep uses 0.48, Bloom 0.42, Vortex 0.88. r7-021 proposed lifting Ribbon milkiness to 0.34. The live tree still carries 0.14, so that row never landed. Step 6 changed the shared water shader instead: WATER_ABSORB vec3f(0.30, 1.05, 3.30), scatterTint amber, slushAlbedo vec3f(0.80, 0.53, 0.26), foamAlbedo vec3f(1.0, 0.66, 0.28).
- Thin body plus low milkiness equals pale wash. Mid-body radius sits near 0.14 m, head-on path near 0.175 m, transmit near red 0.95, green 0.83, blue 0.56. Refracted sky and sand show through a light amber tint. Slush mix at milkiness 0.14 is only 0.119. Sky reflection keeps factor (1 - 0.14*0.88) = 0.88 of Fresnel, so rims read pale sky. Original blue on white snow had hue contrast working for it. Amber on golden sand has hue working against it. Value contrast has to do the job, and milkiness is the value knob.

## Evidence call

- Capture artefact, primary: task report says cast twice, with zero hold duration recorded. Hold behaviour plus 2.46 s figure-eight period plus blend ramp plus end-on throw fully explains a faint still from a tap or a late shot. Two casts with the same capture timing repeat the same artefact.
- Real weakness, secondary: milkiness 0.14 stayed at the original clear-water value while every shared colour moved amber onto amber sand. Even a perfect hold shot will read thinner and paler than the other four abilities. That part is a palette miss from Step 6, proven by the live literal at ribbon.js:622 against the r7-021 table.

## Exact smallest next diff proposal

Gate first, diff second. Take the hold shot below on the live build. If the held body still reads faint, apply one literal:

File: src/spells/ribbon.js line 622
Old: water.setParams(s, PROFILE_TUBE, 0.14, clamp01(this.blend * 1.3), n);
New: water.setParams(s, PROFILE_TUBE, 0.34, clamp01(this.blend * 1.3), n);

Effect size: slush mix 0.119 to 0.289, scatter factor (0.55 + 1.3*milk) 0.73 to 0.99, sky reflection factor 0.88 to 0.70, alpha milk term 0.126 to 0.306. Body gains opaque amber mass and loses pale sky wash. Shape, timing, aim, radius, spray, score lines all stay frozen. Zero new identifiers, zero logic change, palette-step rules hold.

Hold radius 0.205 frozen in this diff. A fatter tube is the second knob if milkiness alone falls short, tried as its own commit with its own shot.

## NaN guards

- This diff touches zero dt code, zero division, zero damp calls. Existing guards stay untouched: tangent length fallback in _writeStrand, segment check dl greater than 1e-5 before tangent division, transport early return at s less than 1e-7 in bending.js, hypot fallback with || 1 in release and splash.
- expDamp with dt 0 returns current blend unchanged, safe. A NaN dt would poison blend and radius for the life of the cast. Upstream dt guard from commit 4ebf2bc covers the controller path. If CEO wants belt and braces inside ribbon.js, one line at update entry: if (!Number.isFinite(dt) || dt <= 0) return; That line is optional and belongs in a guard commit, separate from the milkiness literal.

## Gate screenshot needed

Player POV in Anthony Chrome on the live link, open dune, aim level or slightly up, sun to the side.

1. Hold key 2 for a full 2.5 s. Screenshot at about 2 s while the key stays down. Pass mark: figure-eight body reads as a clear amber stream across the frame, head foam visible, tail taper visible, body separates from sand and sky.
2. Release and screenshot about 0.3 s later. Pass mark: thrown body still reads as a curved stream heading away, spray burst visible around it.
3. Screenshot the splash. Pass mark: droplet fan plus dark score mark on sand.
4. Repeat shot 1 after the milkiness diff from the same spot and aim. Compare side by side. Diff passes only if held body gains clear value separation with zero flat white core and zero muddy brown tube.

A tap cast fails this gate by design and proves nothing. Hold duration goes in the gate note next to each shot.

## Risks

- Milkiness 0.34 may read muddy over golden sand, the exact risk r7-021 flagged for this spell. Shot 4 decides. Trim path: 0.24 as a second single-literal try.
- Shared water shader stays frozen, so Sweep, Bloom, and Vortex keep their passed Step 6 look. Only the Lash strand changes, through its own setParams row.
- Amber clipping risk stays low. Milkiness mixes toward slushAlbedo luminance below foam and scatter peaks, so brightness falls while opacity rises.
- WarmUp, uniform lists, light pool, and strand table stay untouched. Ribbon still declares zero lights, same as original.

## Revert point

Step 6 commit 5040c4a, gate passed Dec 20 19:19 to 19:22 HKT per task context. The proposed diff is one literal in one file, so revert means restoring 0.14 at ribbon.js:622 or reverting that single commit whole.
