# R5B-28 Cross-check: Step 2 gate shot list, exact angles

Scope: read-only cross-check of the Step 2 shot lists in
`r5x-f01-gates.md` and `r5-28-qa-visual.md` against the camera and input
code (`src/core/camera.js`, `src/core/input.js`, `src/core/settings.js`,
`src/main.js`, `src/character/controller.js`). Only this note was written.
No code edited, no screenshots taken.

## Verdict

Step 2 is the sand palette conversion, per COMPANY.md Round 5 and the
Dept F gate list. The sand shot set in `r5-28-qa-visual.md` sits under
its Step 3 because that note predates the Step 1 pass. Same system, new
number. Its three shots are too few to judge a palette, and the crest
recipe cannot be followed as written. The Dept F list has the right five
framings and no angles. This note keeps those five, adds two, and pins
every angle to a number the parent can reproduce in Anthony Chrome.

## Angle facts from code

- Default camera yaw 2.40 rad = 137.5 degrees, pitch 0.24 rad = 13.8
  degrees down, arm 16 m, vertical FOV 1.04 rad = 59.6 degrees at rest,
  about 70 degrees at cruise. Compass convention: 0 = north (+Z),
  90 = east (+X). Default heading is south-east.
- Sun azimuth 118 degrees, elevation 17.0 degrees in current settings.
  On the default heading the sun sits 19.5 degrees left of centre and,
  against the 13.8 degree downward pitch, about 31 degrees above frame
  centre. At cruise FOV that lands inside the top edge. In the hero
  shot the sun disc should just be in frame, upper left.
- Mouse look scale is 0.0022 rad per pixel, so 1 degree = 7.9 px.
  Useful totals: 19.5 degrees = 155 px, 45 degrees = 357 px,
  90 degrees = 714 px, 180 degrees = 1428 px. Each mouse event caps at
  240 px, so big turns take several slow strokes. Total pixels count,
  stroke count does not.
- Mouse down pitches the camera down. Mouse up pitches it up. Pitch
  range is -31.5 degrees (looking up) to +65.9 degrees (looking down).
- Wheel: one standard notch moves the arm by a factor of 1.146.
  Scroll down zooms out, scroll up zooms in. From 16 m: 3 notches in
  = 10.6 m, 5 notches in = 8.1 m, 3 notches out = 21.0 m.
- Mouse yaw also steers. The worm facing chases camera yaw at up to
  about 1.2 rad/s at speed. Every orbited shot below is a transient
  framing: finish the mouse move, wait about 150 ms for the look
  reservoir to drain, shoot inside the next half second. Wait longer
  and the worm has turned into the new heading and the angle is gone.
- Braking never stops the worm. S settles speed near 11 m/s. Any recipe
  that says stop and capture means brake to 11 m/s and capture moving.

## Cross-check findings

1. `r5-28-qa-visual.md` Step 3 crest shot says ride to a crest, stop
   with S, capture. There is no full stop in the controller, and no
   angle is named, so two captures would never match. Replaced by
   shot 3 below, a fixed sun bearing at a fixed pitch.
2. Neither list includes a side-lit shadow face or a close ripple
   frame. A palette can pass the hero shot and still carry blue shadow
   tint or glitter sparkle. Shots 4 and 6 close that hole.
3. The hero framing must match the Step 1 gate framing exactly, so
   palette is the only visible change. `?shot=1` with zero mouse input
   is the only recipe that guarantees that. Manual W riding drifts.
4. `?safe=1` forces original Snow Flow sun, exposure, and post values
   while sand colours stay, and hides worm, props, and objectives. As a
   same-framing twin of the hero it separates palette faults from post
   faults. It judges terrain and sky only. File it as a diagnostic,
   never as gate evidence.

## Capture rules for the set

- Machine: Anthony Windows Chrome for every ride shot. VM shots count
  for title and fallback DOM only, per `r5-28-qa-visual.md`.
- Window 1600x900, full viewport PNG, no crop, quality Medium, hard
  reload before the set, commit hash recorded beside the set.
- Names exactly as listed. A frame showing fallback, block page, or
  title DOM gets that word in its name. The words ride and pov go only
  on frames with a visible 3D scene.
- MD5 every shot against the folder. A duplicate hash under a new name
  fails the set.
- Centre region tripwire from `r5-28-qa-visual.md`: near-black pixels
  under 5 percent of the middle 60 percent of the frame, HUD excluded,
  and at least three luminance bands visible by eye. Human viewing
  still decides pass or fail.
- Record per shot: URL and params, seconds ridden, mouse pixels moved,
  zoom notches, debug camera position where available, any red console
  error verbatim.

## Shot list, exact angles

Angles are offsets from the default heading of 137.5 degrees unless an
absolute yaw is given. Pitch is absolute, positive looking down.

### 1. `screenshots/step02-title.png`

Load, wait 5 seconds, no click. No camera angle, DOM only.
Pass: title readable over the new backdrop, timer and speed at rest,
quality picker shows Medium selected.
Fail: timer or speed moving before the first click, text washed out by
the backdrop.

### 2. `screenshots/step02-sand-ride.png` (hero, repeatable)

URL `?shot=1`. Zero mouse, zero wheel. Capture at 8 seconds in, the
harness ride default. Yaw 137.5 degrees, pitch 13.8 degrees down,
arm 16 m stretching with speed, sun 19.5 degrees left of centre near
the top edge, track forming behind the rider.
Pass: warm gold sand on lit faces, warm shade on shadow faces, crest
lines and slip faces readable, sky and haze in the same warm family,
zero blue snow tint anywhere in frame.
Fail: grey or pink sand, blown white crests, blue shadows, black or
near-black centre, sun disc clipped into a white blob at the top edge.

### 3. `screenshots/step02-sand-crest.png` (into the sun)

Manual ride. Click centre, hold W 3 seconds, then mouse left 155 px
(yaw 118 degrees, dead on the sun azimuth) and mouse up 155 px (pitch
-5.7 degrees, looking slightly up). Shoot inside half a second.
Sun sits about 23 degrees above frame centre, horizon in the lower
third, backlit crest rim in the lower frame.
Pass: sky gradient warm at the horizon with no banding, horizon blends
into distant dunes with no hard seam, crest rim glows warm without
white clipping, near slope keeps ripple detail in shade.
Fail: orange fog wall, gradient bands, halo ring, shaded slope crushed
to black.

### 4. `screenshots/step02-sand-shadow.png` (side light)

Manual ride. Click, hold W 3 seconds, mouse right 714 px (yaw offset
+90 degrees, absolute 227.5 degrees), mouse down 50 px (pitch
20.1 degrees down). Shoot inside half a second. The sun now rakes
across the frame from the left, so lit face, crest line, and shadow
face sit side by side in one frame.
Pass: shadow face warm brown with visible ripple shading, clear value
step at the crest, no blue or purple in shade, spray warm where it
crosses the light.
Fail: blue shadow tint, flat single-tone slope, crest step lost.

### 5. `screenshots/step02-sand-trench.png` (looking back, front lit)

Manual ride. Click, hold W 4 seconds so the trench is long, scroll up
3 notches (arm 10.6 m), mouse right 1428 px in slow strokes (yaw
offset 180 degrees, looking back along the track), mouse down 141 px
(pitch 31.5 degrees down). Shoot inside half a second. Heading is now
317.5 degrees, 19.5 degrees off dead opposite the sun, so trench walls
and berms are front lit.
Pass: trench floor shows warm compressed colour distinct from untouched
sand, berms catch light on their sun side, spice flecks visible if the
palette step includes them, trail reads as one continuous cut.
Fail: trench floor same value as the field, walls reading as hard
geometry cliffs, white spray residue along the trail.

### 6. `screenshots/step02-sand-ripple.png` (close ground)

Manual ride. Click, hold W 2 seconds, hold S 2 seconds to settle near
11 m/s, scroll up 5 notches (arm 8.1 m), mouse down 255 px (pitch
45.8 degrees down), yaw offset zero. Near slope fills the lower two
thirds of the frame.
Pass: ripple ridges readable as light and shade stripes, sparkle stays
grain sized, sand colour holds at close range with no grey wash.
Fail: glitter carpet, ripples gone flat, close sand blown white or
muddy brown.

### 7. `screenshots/step02-debug.png` (debug twin of the hero)

URL `?shot=1&debug=1`, zero mouse, capture at 8 seconds, same framing
as shot 2, F2 panel open.
Pass: panel shows a real adapter name, sun elevation and exposure at
the Step 2 values the palette owner named, camera position recorded,
no last error.
Fail: adapter missing, last error text present, values off the named
baseline. A clean panel under a black centre still fails shot 2.
Pixels decide.

### Conditional. `screenshots/step02-safe-diagnostic.png`

Only if shot 2 looks wrong. URL `?safe=1&shot=1`, zero mouse, capture
at 8 seconds. Same angles as the hero, original sun and post, worm and
props hidden.
Read: sand warm here and wrong in shot 2 points at post or exposure.
Sand wrong in both points at the palette values themselves.

## Pass rule for the gate

All seven shots viewed at full size, bugs listed from pixels actually
seen, fixes re-shot at the same angles above, new frames viewed before
passing. One black frame, one duplicate hash, or one blue shadow face
holds the gate. Step 3 does not start on a held gate.

## Sources read for this note

- `COMPANY.md` Round 5: Step 1 pass, Step 2 palette preparation.
- `docs/company/r5x-f01-gates.md`: Step 2 framings and pass checks.
- `docs/company/r5-28-qa-visual.md`: evidence audit, tripwires, sand
  shot set under its Step 3.
- `src/core/camera.js`: default yaw, pitch, arm, FOV, zoom factors.
- `src/core/input.js`: look scale, per-event cap, wheel scale.
- `src/core/settings.js`: sun azimuth 118, elevation 17.0.
- `src/main.js`: `?shot`, `?debug=1`, `?safe=1` behaviour.
- `src/character/controller.js`: facing chase rate, brake floor 11 m/s.
