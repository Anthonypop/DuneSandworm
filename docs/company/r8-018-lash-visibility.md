# r8-018 Lash visibility: capture artefact, one literal in reserve

Verdict: capture artefact is the best fit for the gate stills. A mechanism defect stays unproven. The pale puff matches a short tap plus release spray. A real second weakness exists: amber body over golden sand has far less contrast than blue water over white snow. Fix order: proper hold shot first, then one milkiness literal only if that shot still reads pale.

## Teach-back of original mechanism

Sources reread line by line: src/spells/ribbon.js (741 lines), src/spells/spellSystem.js, src/core/input.js spell keys, src/spells/bending.js helpers, src/shaders/water.fragment.wgsl body terms, SNOWFLOW_NOTES.md, PROGRESS.md, r7-021 and r7-025 spell notes.

- Key 2 is the only held ability. input.js sets spellHeld2 true on Digit2 keydown and false on keyup, blur, and pointer lock loss. spellSystem.js:196-201 polls that flag every frame through holdRibbon(). Keys 1, 3, 4, 5 fire once on spellPressed. A tap pattern that works for the other four gives Lash almost no time to exist.
- trigger() seeds the tip at the right hand, count 0, blend 0. update() eases blend toward 1 at expDamp rate 5.5 while held. Blend values: 0.42 at 0.1 s, 0.67 at 0.2 s, 0.89 at 0.4 s, 0.96 at 0.6 s. Radius scales with blend at ribbon.js:592, so a 0.1 s tap draws at 42 percent thickness.
- _driveTip() aims the tip at hand plus camera forward times reach 2.5 m, plus a Lissajous swing in camera right and up: a spans about plus or minus 2.14 m, b spans about plus or minus 1.18 m, phase rate 2.55 rad/s, full cycle about 2.46 s. A stiff spring, k 210, damping ratio 0.92, chases that target. Aim comes from the camera, so level aim keeps the figure-eight broadside to the viewer.
- The body is a record of tip travel. _commit() stores a sample every STEP 0.20 m, ring holds SAMPLES 46, full spine about 9.2 m of path. Tip speed from the swing terms runs roughly 4 to 6 m/s, so the spine needs about 1.5 to 2.0 s of hold to fill. Early frames show a short stub near the hand.
- Section: RADIUS 0.205 m, profile smooth01(u/0.10) times (1-u)^1.05, stretch clamp 0.55 to 1.35 from tip speed at commit time. Fat shoulder diameter is about 0.4 m, width times SECTION_ASPECT 1.55 when the broad face shows. Twist runs ctx.time times 2.4 plus dist times 1.35, so parts of the body turn edge-on in every still. Edge-on spans nearly vanish by design.
- Release throws the body. release() steers the head onto camera forward plus 0.18 up, THROW_STEER 5.5, thrust 62 decaying, speed cap THROW_SPEED 21 m/s, gravity on. _burst() sheds about 70 spray droplets at release. Tail drains one sample per TAIL_LIFE/SAMPLES/rate, base 1.25/46 = 0.027 s per sample, rate rising with throw time, splash rate 7.0. A tap leaves few samples, so the thrown body drains in a few tenths of a second and the spray puff is the main thing a still can catch.
- Ribbon declares zero spell lights, ribbon.js comment block near line 630. Every other ability carries a light pool that paints sand and sells presence in a still. Lash gets sun and sky only.
- Milkiness is 0.14 at ribbon.js:622, lowest of the shared water bodies. r7-021 proposed 0.34 for Step 6. r7-025 records applied Step 6 keeping milkiness at original values. In water.fragment.wgsl, milk drives slush mix (vMilk times 0.85), scatter strength (0.55 plus 1.3 times vMilk), sky fill, and Fresnel wash cut (1 minus vMilk times 0.88). At 0.14 the body stays mostly clear refraction of warm sky over warm sand. Original blue over snow had hue contrast doing the visibility work. Amber over sand loses that gift.
- Hint text at index.html:178 reads "2 lash" with zero hold cue. A gate operator tapping 2 twice follows the hint as written.

## Evidence for capture artefact

1. Gate report: cast twice, tiny pale puff in stills. That matches tap, release burst of about 70 small droplets (size 0.020 to 0.060), short spine draining fast, blend well under 1.
2. Surge, Blow, Shards, Devil all read amber in the same gate. Shared water shader, strand upload, and warmUp path therefore work. A broken strand write would hit those bodies too.
3. Lash alone needs hold time, spine fill time, and blend time. Stills taken on a tap schedule miss all three.
4. Zero lights plus milk 0.14 plus edge-on twist spans explain pale and thin even in a fair still. Contrast loss from the palette swap is real, separate from capture timing.

## Exact smallest next diff proposal

Step A, zero code: recapture with a true hold per gate list below. Pass means zero source change for visibility, hint text change only.

Step B, only if Step A still reads pale, one literal plus one hint string, own commit:

- src/spells/ribbon.js:622: `water.setParams(s, PROFILE_TUBE, 0.14, clamp01(this.blend * 1.3), n);` becomes `water.setParams(s, PROFILE_TUBE, 0.34, clamp01(this.blend * 1.3), n);`
- index.html:178: `2 lash` becomes `2 hold lash`, rest of hint line byte identical.

Expected gain from 0.14 to 0.34: slush mix 0.119 to 0.289, scatter factor 0.732 to 0.992 (about plus 35 percent), Fresnel wash factor 0.877 to 0.701. Body reads opaque spice, sky reflection wash drops, hue separates from sand. Radius, timing, aim, throw, spray, brushes stay frozen. Hold RADIUS 0.205 in reserve as a later step (0.24) only if milk alone fails a second gate.

## NaN guards

- Proposed diff adds zero division, zero damp calls, zero new identifiers, zero uniforms. Milkiness literal 0.34 is finite. Hint string is inert.
- Existing guards stay untouched: release normalise uses hypot or 1, _writeStrand guards tangent length under 1e-5, seed right vector guards rl under 1e-4, degenerate segment dl over 1e-5 before transport, _splash speed uses hypot or 1, clampRange bounds stretch.
- dt rule from SNOWFLOW_NOTES.md stands: never feed dt 0 into damp or division. Ribbon h equals min(dt, 1/60) in _driveTip and _retire, expDamp passes NaN through forever, so the controller dt guard commit 4ebf2bc stays load bearing. This diff touches zero dt code.
- Reserved WGSL words: zero WGSL edits, so patch, filter, pass, sample, type, match, move, final, common stay clear.

## Gate screenshots needed

Player POV in Anthony Chrome, live build, open sand, level aim, character centred, sun side view if easy.

1. Hold Digit2 for 2.5 s. Shot at about 1.2 s of hold: figure-eight body visible from hand, amber separates from sand, broad face spans read solid.
2. Same hold, shot at about 2.4 s: spine near full length, tail taper visible, score lines where low spans touched sand.
3. Release, shot about 0.25 s after keyup: thrown arc curving onto aim, spray burst around body, body still thick.
4. Tap comparison shot, quick tap and immediate still: expect small puff. This shot proves the artefact reading side by side with shots 1 to 3.
5. Idle shot after drain: sand, character, track match green gate, zero residue strand, zero black canvas, console clean.

Pass bar: shots 1 to 3 read as one clear spice stream at a glance. Fail on shot 1 or 2 still pale triggers Step B literal, then repeat shots 1 to 3 only.

## Risks

- Milk 0.34 may read muddy or flat, losing the clear stream feel. r7-021 flagged this exact risk. One literal makes the trial cheap and revert instant.
- Scatter gain plus 35 percent could push sun-facing spans toward pale gold at frozen exposure 0.105. Blow core already sits nearest clipping per PROGRESS.md, Lash has zero lights, so risk stays low. Watch shot 1 crest spans.
- Hint grows by five characters. Check hint fit on narrow window in the same gate.
- Hold instruction in gate notes matters more than code here. Future ability gates should state hold time for key 2 every round, since tap habit returns fast.

## Revert point

Step 6 commit 5040c4a, gate PASSED Dec 20 19:19 to 19:22 HKT, is the visibility baseline. Step 4b scarf panel is a separate push with its own gate, keep it out of this diff. Revert of Step B is one git revert restoring milkiness 0.14 and hint text, zero state migration, warmUp and uniform wiring untouched at every point.
