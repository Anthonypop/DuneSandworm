# r7-070 Step 8 riding, plain words for Anthony

Verdict: approve Step 8 in three tiny commits, in order 8a, 8b, 8c.
Each commit gets its own screenshot gate in Anthony Chrome.
Step 8 starts after the Step 4a, 5, 6 and 7 gates pass.
This note edits zero source files. It only gives the exact plan.

## The one picture to hold

Snow Flow already has a surfboard hidden inside it.
Hold right mouse and the character stops walking.
The character leans, carves, throws a wake and gains speed downhill.
A worm ride needs that same body feel, switched on all the time.
Step 8 flips that switch, guards the clock maths, then adds a Space hop.
The worm body from Step 7 later sits under a rider who already rides well.

## Teach-back: original controller, line by line in plain words

File: `src/character/controller.js`, 307 lines in the current tree.

- Lines 27 to 35 hold the feel numbers. Walk speed 2.5, run speed 5.4.
  Surf top speed `SURF_MAX` 19.5, thrust `SURF_THRUST` 11.0,
  turn rate `SURF_TURN` 2.35 rad/s, sideways grip `SURF_GRIP` 7.5.
- Lines 58 and 59 hold the mode. `surf` is a smooth 0 to 1 blend.
  `surfActive` is the raw held flag. Zero means walk. One means surf.
- Input lives in `src/core/input.js`. Right mouse held sets `input.surf`
  at lines 68 to 75. Pointer lock loss and window blur clear it.
  Space has zero binding today. Keys 1 to 5 use a one-frame press flag,
  `spellPressed`, cleared each frame in `endFrame`. Space copies that shape.
- Controller line 120 copies `input.surf` into `surfActive` every frame.
  Line 123 eases `surf` toward 1 at rate 2.6, toward 0 at rate 3.4.
  Line 128 picks the physics: `surf` above 0.5 runs `_surfStep`,
  else `_walkStep` runs. Pose blends smoothly. Physics switches once.
- `_walkStep`, lines 162 to 190: WASD gives a wished velocity,
  speed caps at walk or run speed, facing eases toward travel.
  This code stays in the file after Step 8, asleep, ready for a revert.
- `_surfStep`, lines 192 to 247, is the worm feel already built:
  - Steer, lines 194 to 200: A/D plus mouse camera yaw lead turn `facing`.
  - Thrust, lines 211 to 220: push along facing at 11.0, every frame,
    with zero key held. W adds zero extra push while surfing.
    S subtracts 14 and acts as the brake. Slope adds or scrubs push:
    downhill gains, uphill loses, from the terrain normal times 26.
  - Grip, lines 222 to 230: sideways velocity bleeds off at rate 7.5.
    A hard turn keeps a little sideways slide. That slide reads as drift.
  - Drag and cap, lines 232 to 246: quadratic drag, then a hard cap
    at 19.5. Flat ground thrust beats drag, so speed settles at the cap.
  - Hard carve at speed adds small camera shake, lines 202 to 209.
- Grounding, lines 130 to 138: X/Z move first, then the terrain height
  at the new spot becomes `groundY`, and `position.y` eases to it
  at rate 26. Vertical velocity stays zero. Zero airborne state exists.
  Breach adds vertical motion at exactly this spot.
- Lean chain, lines 140 to 155: acceleration equals velocity change
  divided by `h`, the frame step. Sideways acceleration sets lean
  and carve. Camera roll follows lean in `src/core/camera.js`
  lines 146 to 148. Speed streaks scale with `surf` at line 155.
- Gait, lines 249 to 291: feet step only while walking slowly.
  Surfing freezes gait phase, so feet stay planted on the board.
  On a worm, planted feet read as a rider stance. Good.
- Readers of `surf` need zero edits when `surf` holds 1:
  figure pose in `figure.js` lines 236, 365, 518;
  ground stamps in `snowContact.js` lines 77 and 78;
  wake in `surfWake.js` line 281, live above speed 1.6;
  overlay readout in `overlay.js` line 416.
  Keeping the name `surf` keeps every reader working. Renames wait.

## dt discipline: what landed, what hole remains

`SNOWFLOW_NOTES.md` ranks the black scene root cause 1 as NaN camera roll.
A title gate fed dt 0, acceleration divided by 0, lean and carve went NaN,
camera roll went NaN, every vertex projected to NaN, canvas went black.
HUD is DOM, so HUD stayed alive over the black canvas.

PROGRESS.md records NaN guard commit 4ebf2bc. Current controller line 117:

```js
const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
```

That guard fixes dt 0 division. Two holes remain:

1. NaN dt still passes. `Math.max(NaN, 1 / 240)` returns NaN.
   Division by NaN poisons lean, carve and roll again, forever.
   `expDamp` in `camera.js` line 234 passes NaN through the same way.
2. dt 0 now steps physics at 1/240 s. `src/main.js` line 212 sends dt 0
   while freezeTime is on. Every other system freezes.
   The controller alone creeps, and surf thrust keeps adding speed.
   With always-riding on, freeze and any title gate would let the
   worm drive away slowly behind a frozen scene.

Rule from here: dt 0 and NaN dt mean zero physics step, clean state.
Any new division divides by guarded `h` only, after the guard runs.

## Exact proposed diff

### 8a dt guard completion. Land first, alone.

File `src/main.js`, after line 211. Guard the clock at the source,
so every system downstream receives a finite, non-negative dt.

```js
        if (dtMs > 100) dtMs = 100;
```
becomes
```js
        if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 0;
        if (dtMs > 100) dtMs = 100;
```

File `src/character/controller.js`, lines 115 to 117. Replace the
comment and clamp with an early return on a dead clock:

```js
        // NaN guard: a dead clock means zero step and clean state.
        // dt 0 once poisoned lean, carve and camera roll forever
        // through the acceleration division below.
        if (!Number.isFinite(dt) || dt <= 0) {
            this.footfall = false;
            return;
        }
        const h = Math.min(dt, 1 / 30);
```

Why `footfall` clears first: contact reads `footfall` each frame.
A stale true value during freeze would stamp the same print again.
Normal dt behaviour stays identical. Freeze truly freezes the rider.
A future title gate can safely feed dt 0 or skip the update call.
`expDamp` with dt 0 returns the current value, safe on its own.
NaN dt now dies at the main.js source guard before reaching it.

### 8b always-riding. Three lines, one file.

File `src/character/controller.js` lines 58 and 59:

```js
        this.surf = 1;
        this.surfActive = true;
```

Line 120:

```js
        this.surfActive = true; // worm riding is the default state
```

That is the whole commit. `surf` holds 1 from frame one.
`_surfStep` runs every frame. Pose, wake, ground trench, lean,
carve and streaks all read full surf with zero edits in their files.
Feel numbers stay frozen this commit: cap 19.5, thrust 11.0,
turn 2.35, grip 7.5. Speed tuning gets a later commit and gate.
Controls after 8b: mouse and A/D steer, S brakes, W does nothing,
right mouse does nothing. The right mouse binding stays in input.js,
harmless, and cleanup waits for a later cosmetic commit.
Hint text in `index.html` line 178 still says wasd to move.
Updating that line is a UI commit, kept apart from physics.

Watch item: thrust runs with zero keys held, so the worm drives
itself from the first frame, even before the click for pointer lock.
The gate shot below waits 10 s before clicking to measure this.
If the rider ends far from spawn or pinned at the play area edge,
the fix is one separate commit: a started flag in main.js that
feeds dt 0 until first pointer lock, safe after 8a. Decide from
the screenshot, one system at a time.

### 8c breach on Space. Trigger plus small hop first.

File `src/core/input.js`. Add beside `surf` at line 21:

```js
    breachPressed: false, // Space, set on keydown, cleared each frame
```

Keydown handler, after the `e.repeat` guard at line 94, before the
spell lookup. The repeat guard already blocks held-key repeats:

```js
        if (e.code === "Space") {
            e.preventDefault();
            input.breachPressed = true;
        }
```

`preventDefault` stops page scroll. Clear the flag in three places,
matching the `spellPressed` and `surf` pattern: `endFrame` beside
line 150, pointer lock loss beside line 55, blur beside line 111.

File `src/character/controller.js`. Constructor, after line 59:

```js
        this.vy = 0;
        this.airborne = false;
        this.landed = false;
```

Update, after the surf ease at line 123:

```js
        this.landed = false;
        if (input.breachPressed && !this.airborne && this.speed > 3) {
            this.airborne = true;
            this.vy = 8.5;
        }
```

Grounding line 138, `this.position.y = expDamp(...)`, becomes:

```js
        if (this.airborne) {
            this.vy -= 22 * h;
            this.position.y += this.vy * h;
            if (this.position.y <= this.groundY) {
                this.position.y = this.groundY;
                this.vy = 0;
                this.airborne = false;
                this.landed = true;
                rig.addTrauma(0.25);
            }
        } else {
            this.position.y = expDamp(this.position.y, this.groundY, 26, h);
        }
```

Arc maths: launch 8.5, gravity 22, apex near 1.6 m, air time near
0.77 s. Small first hop on purpose. Bigger breach values tune later,
one value per gate. XZ surf physics keeps running in air, so steering
and thrust stay live through the arc. Speed gate 3 m/s means a braked
standstill Space press does nothing. `landed` gives spray and shake
one clean frame to read in a later commit.

Sequence note: Step 7 worm body owns the final breach look.
When the worm exposes a back height at the rider X/Z, the grounding
target swaps from sand height to worm back height, and breach moves
the worm while the rider follows. The 8c hop proves trigger, arc,
landing and camera feel before that swap. Contact and wake keep
stamping during the hop in this first version, since they read
`surf` and speed only. The gate shot decides if an airborne check
earns its own small commit next.

## Risks

- NaN dt, top risk: one NaN frame poisons lean, carve, camera roll
  and every damped value it touches, and NaN never washes out.
  8a guards the source in main.js plus the one division site.
  Shot mode bypass hid this bug class before, so gate shots must
  include the real load, wait and click path.
- Reserved WGSL words: `patch`, `filter`, `pass`, `sample`, `type`,
  `match`, `move`, `final`, `common` stay banned as identifiers,
  per `SNOWFLOW_NOTES.md`. Step 8 touches zero WGSL files and adds
  zero shader identifiers. `breachPressed`, `airborne`, `landed`
  and `vy` are JS names only. Risk stays zero while scope holds.
- warmUp: Step 8 adds zero materials, so zero new `whenReady`
  gates are owed. Boot warmUp in main.js lines 168 to 200 stays
  untouched. The Step 7 worm mesh owes its own warmUp entry
  before its gate, behind the loading screen.
- Stock materials: Step 8 adds none. Babylon `StandardMaterial`
  stays banned for new systems, per root cause 3 in the notes:
  zero stock lights exist in this scene, and first compile inside
  a render frame risks a hitch or a failed pipeline.
- Runaway before click: covered in 8b. The 10 s wait shot decides
  whether a started flag commit comes before 8c.
- Small hop, big camera: camera ground lift in `camera.js`
  lines 182 to 199 raises the arm over terrain. A 1.6 m apex may
  read small from the rig. Tune `vy` after the gate shot.
- Speed feel: cap 19.5 with auto thrust may feel fast on spawn.
  Tuning waits for its own commit. One system at a time.

## Screenshot gate criteria, Anthony Chrome, player POV

8a gate:
1. Load, wait 5 s, click in. Dunes, golden ridges, rider and sky
   all drawn. Zero black canvas. Horizon level.
2. Freeze time on for 3 s, then off. Rider holds still during
   freeze, motion resumes clean, zero jump, zero black frame.

8b gate:
3. Wait 10 s before clicking, then click. Rider still near spawn
   country, scene alive. This shot judges the runaway watch item.
4. No keys for 3 s after click. Rider in surf stance, worm speed
   building, wake trench trailing behind. Zero footprints.
5. Hold A, then D, at speed. Lean and camera bank visible, trench
   curves, horizon returns level after release. Hold S: speed
   scrubs down. Release S: speed builds back toward the cap.

8c gate:
6. Space at speed, three shots: launch, apex with clear air under
   the rider, landing with trench resuming and a small shake.
7. Brake with S to near stop, press Space: zero hop.
   Hold Space at speed: one breach only, repeats ignored.
8. Console clean in every shot: zero shader compile errors,
   overlay surf readout at 1.00, speed readout sane.

## Revert point

Last green commit before Step 8, per the safe diff rules in
`SNOWFLOW_NOTES.md`. Today that chain runs through Step 2b plus
Step 3 gate PASSED, Step 4a commit c0f3038 and Step 5 commit
eb53fd1 per PROGRESS.md, with Step 6 pushing. Step 8 starts only
after Steps 4a to 7 pass their gates, so the revert target is the
Step 7 green commit, hash recorded by the parent at push time.
8a, 8b and 8c each land as their own commit and push.
Any gate failure reverts that one commit only.
Keep 8a even if 8b or 8c revert: the dt guard stands alone.

## Say it back, Anthony

Surf mode already is the worm ride: auto thrust, steer, brake,
lean, wake. Step 8 pins surf at 1 with three lines, guards the
clock so dt 0 and NaN can never black the screen again, then
wires Space to a small hop that grows into the full breach
once the worm body lands.
