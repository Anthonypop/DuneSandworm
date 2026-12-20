# r8-017 Lash visibility: capture artefact first, contrast fix second

Employee 17, round 8. Note only. Zero source files edited.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-025-6-spells.md,
src/spells/ribbon.js line by line, spellSystem.js, input.js,
bending.js, waterBody.js setParams, water.fragment.wgsl body terms.

## Verdict

Size problem: capture artefact until proven otherwise. The stills
show a tiny pale puff twice. Hold time at capture is unrecorded.
Lash is the only held ability. A tap gives a tiny puff by design.
Colour problem: real, proven by values. Milk 0.14 plus zero lights
plus amber on golden sand gives low contrast. Original blue on
white snow had contrast for free. Step 6 kept every original
thickness and milk value while the ground changed under it.

Order of work: one proper hold shot first, zero code. Then the
one line milk diff below if the held body still reads pale.

## Teach-back: original Ribbon mechanism

- Input: input.js sets spellHeld2 true on Digit2 keydown, false on
  keyup. spellSystem.js line 199 polls it every frame through
  holdRibbon. Keys 1, 3, 4, 5 fire once per press. Key 2 alone
  needs a sustained hold. cast(2) from console only starts a hold.
- Trigger: ribbon.trigger acquires one water strand, sets held and
  active, seeds the tip at the right hand. Blend starts at 0.
- Blend: update eases blend toward 1 at rate 5.5 per second while
  held. Blend reaches about 0.42 at 0.1 s, 0.67 at 0.2 s, 0.94 at
  0.5 s. Radius and alpha scale with blend. A tap stays thin.
- Aim and shape: _driveTip springs the tip toward a target 2.5 m
  along camera forward from the hand, plus a figure-eight in the
  camera right and up plane. Phase rate 2.55 rad per second.
  Side swing amplitude about 1.70 m plus 0.44 m harmonic. Vertical
  swing about 0.92 m plus 0.26 m harmonic. Spring k 210, damping
  ratio 0.92, step capped at 1/60 s. The pattern stays broadside
  to the viewer by construction.
- Body: the spine records where the tip has been. One sample per
  0.20 m of tip travel, 46 samples, about 9.2 m of record. A full
  body needs roughly one to two seconds of held swing to fill.
  Column 0 is the live tip. Radius peaks at RADIUS 0.205 m, then
  profile taper, speed stretch 0.55 to 1.35, and blend scale it
  down. Section aspect 1.55 flattens the tube, so edge-on parts
  vanish by design and broad faces catch the light.
- Release: keyup throws the body. Head steers onto camera forward
  plus 0.18 up over about 0.2 s, thrust builds toward 21 m per
  second, gravity and drag apply, ground contact splashes and
  pins the head. Tail drains over TAIL_LIFE 1.25 s scaled by rate.
  A thrown body flies away from the camera and foreshortens fast.
  A still taken late after release shows a small end-on shape.
- Shading: ribbon.js line 622 calls setParams with milk 0.14 and
  alpha clamp01(blend times 1.3). Compare Surge milk 0.48, Blow
  0.42, Devil 0.88. Lash declares zero spell lights, by original
  design, recorded at ribbon.js lines 628 to 635. In
  water.fragment.wgsl, low milk means weak slush fill (mix factor
  milk times 0.85, so 0.12), weaker scatter (0.55 plus 1.3 times
  milk, so 0.73), and strong untinted sky reflection (factor 1
  minus milk times 0.88, so 0.88). Pale wash over sand follows
  directly from those three numbers.

## Evidence for artefact over defect

1. A puff appeared twice. Trigger, strand acquire, spine write,
   water shader, and blend all ran. A dead path shows nothing.
2. Surge, Blow, Shards, and Devil read amber in the same gate.
   Shared water body, shared shader, shared warmUp all work.
3. Lash alone needs hold time, spine fill time, and blend time.
   The other four reach full alpha from one press with envelope
   multipliers 1.3 to 1.5. Equal tap treatment gives unequal size.
4. Radius at tap timing: blend near 0.4, profile peak near the
   head, stretch below 1 at swing speed. Peak radius lands near
   0.05 m. Alpha taper divides vRadius by 0.055, so much of the
   body sits under full alpha. Tiny and pale matches the maths.
5. Missing evidence: hold duration, delay from release to shot,
   camera pitch. Without those three facts, a size defect claim
   has no support. The hold shot below supplies them.

## Exact smallest next diff

Gate first with zero code. If the held body reads pale, apply
this one line and nothing else:

File: src/spells/ribbon.js, line 622, inside _writeStrand.

Old: water.setParams(s, PROFILE_TUBE, 0.14, clamp01(this.blend * 1.3), n);
New: water.setParams(s, PROFILE_TUBE, 0.38, clamp01(this.blend * 1.3), n);

Effect by the shader maths: slush mix 0.12 to 0.32, scatter
factor 0.73 to 1.04, sky reflection factor 0.88 to 0.67, alpha
floor term milk times 0.9 from 0.13 to 0.34. Body gains amber
fill and loses pale sky wash. Value stays under Blow at 0.42,
so Lash keeps its clear-stream character among the five.

Held back for a second slice, only if the gate still shows a
thin body at full hold: RADIUS 0.205 to 0.235 at ribbon.js
line 46. One change per gate keeps cause and effect readable.
Adding a spell light stays out. Original design says zero
lights, and a light costs pool slots shared with four spells.

## NaN guards

- The diff is one finite literal. Zero new division, zero new
  damp call, zero new identifier, zero uniform change.
- Existing guards stay untouched: tangent length checks at
  ribbon.js lines 540 to 550, segment length check dl over 1e-5
  before transport, hypot fallbacks with or 1 in release and
  splash, spring step h capped at 1/60.
- dt 0 safety: expDamp with dt 0 returns the current blend.
  Spring integration with h 0 moves nothing. Tail drain divides
  by constants TAIL_LIFE, SAMPLES, and rate, all positive.
- Milk 0.38 sits inside the 0 to 1 range every shader term
  expects. Path clamp 0.01 to 3.0 bounds every exp call.

## Gate screenshot needed

Player POV in Anthony Chrome, live link, clicked in, default
settings. Three shots, camera still, aim level across a dune
face so sand fills the background behind the body:

1. Hold 2 for a full two seconds. Shot near 1.5 s into the hold,
   key still down. Pass: figure-eight body spans a wide arc in
   front of the character, amber fill readable against sand,
   broad faces bright, edge-on parts thin. This shot alone
   settles artefact versus defect.
2. Release after the hold. Shot about 0.3 s after keyup. Pass:
   thrown arc curving onto aim, droplet burst visible, splash
   spray and scored line on landing.
3. One quick tap of 2, shot at once. Pass: small puff, matching
   the Dec 20 stills. This confirms tap behaviour is original
   design and the hint may need the word hold near 2 lash.

Run shot 1 before the diff and again after. Same spot, same aim,
same hold length. Fail on a full-hold body that stays a small
puff, a white clipped core, or a black canvas. A pale full-size
body before the diff and a readable amber body after it closes
the topic.

## Risks

- Amber clipping: scatter factor rises 43 percent. Lash had the
  lowest clipping risk of the five per r7-025, zero lights and
  thin body. Watch the head foam zone in shot 1 for white core.
  Trim path if clipped: milk 0.38 down to 0.30, one line again.
- Character drift: milk 0.38 approaches Blow at 0.42. Lash may
  read closer to the other spells. Acceptable for spice family
  unity. Radius and motion still separate the five.
- Hint wording: players may keep tapping 2. A hint change is a
  UI step with its own gate. Record it, keep it out of this diff.
- WarmUp: zero new material, zero new pipeline. Existing water
  warmUp strands exercise the same shader path.

## Revert point

Last green: Steps 4a, 5, 6 gate PASSED Dec 20 19:19 to 19:22
HKT, Step 6 commit 5040c4a per PROGRESS.md. The milk diff lands
as its own commit after the hold shot. Revert is one git revert
of that commit, restoring milk 0.14, with every other system
untouched.
