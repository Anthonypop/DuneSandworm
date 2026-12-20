# Dept G6: step commit message drafts

Release and Comms. Drafts only. CEO fills the bracketed fields from the
actual gate evidence before any push, then deletes unused lines.

## Rules for every step commit

- Subject line: `step N: <system> <verb phrase>`, 72 characters max.
- Body: what changed, why, and the gate evidence. Three short blocks.
- Name the screenshot files viewed. A gate claim needs a viewed POV shot.
- Name the build result exactly as run. Write `not run` when it was not run.
- One system per commit. Extra systems wait for their own step.
- Credit stays in README. Snow Flow by Noniv, MIT licence, LICENSE untouched.

## Template

```text
step N: <system> <verb phrase>

What: <files and values changed, one line each>
Why: <the player visible result this step adds>
Gate: <screenshot files viewed, what they show>
Build: <command and result>
```

## Step 1: pristine Snow Flow base (landed)

Known evidence: gate passed in Anthony Chrome on Dec 20, 2026, 18:41 to
18:43 HKT. Snow scene renders, W moves downhill with a track, camera
follows. Green base commit 25e6800. Live title reads
`SANDWORM step 1 snowflow copy`.

```text
step 1: restore pristine Snow Flow base

What: pristine Snow Flow tree copied in as the rebuild base
Why: every later system lands on a scene proven to render
Gate: Anthony Chrome POV, snow scene renders, W rides downhill
with track, camera follows, Dec 20 2026 18:41 to 18:43 HKT
Build: [command and result]
```

## Step 2: sand and sky palette

Scope from the r5 palette notes: values only. Terrain, sand shader, and
sky constants change. Code shape, sun elevation, and exposure stay at
pristine values so the screenshot isolates colour.

```text
step 2: turn snow palette to sand and desert sky

What: warm sand albedo and ripple tint in [files]
What: desert sun and dust haze values in [files]
Why: dunes and horizon read as desert with shading bands intact
Gate: [r5-step02-sand-pov.png] viewed, warm sand, warm horizon,
zero blue snow tint, dune shading readable
Build: [command and result]
```

## Step 3: title screen and HUD

Scope from r5-17 and r5-18: title reskin plus HUD over a live scene.
Boot element ids stay intact. Timer and speed stay at rest before the
first click.

```text
step 3: add SANDWORM title screen and HUD

What: title, tagline, controls card, quality picker in index.html
What: speed, spice count, timer, ability list in [hud file]
Why: player sees the game name, controls, and ride state at a glance
Gate: [title shot] viewed, timer at rest before click
Gate: [hud ride shot] viewed, HUD readable over live dunes
Build: [command and result]
```

## Step 4: rider stillsuit and scarf

Scope from r5-08 and r5-09: palette values and scarf panel inside the
existing cloth budget. Solver shape stays proven and stable.

```text
step 4: dress rider in stillsuit palette with long scarf

What: dark stillsuit palette and spice accents in [files]
What: longer scarf panel and speed streaming in [files]
Why: rider reads as a desert figure against the sand
Gate: [rider behind shot] viewed, scarf streams at speed
Gate: [rider still shot] viewed, scarf settles at rest
Build: [command and result]
```

## Step 5: trench, wake, and spray recolour

Scope from r5-03 and r5-13: colour only. Stamp size, wake height, and
particle counts keep pristine values until colour passes its gate.

```text
step 5: recolour trench, wake walls, and spray to sand

What: trench floor and berm colours in [files]
What: wake wall albedo and spray colour in [files]
Why: the trail behind the rider reads as moved sand
Gate: [trench behind shot] viewed, walls and berms sand coloured
Gate: [spray shot] viewed, spray curtain warm in sunlight
Build: [command and result]
```

## Step 6: sand and spice abilities

Scope from r5-14 and r5-15: rename and recolour the five spells to Sand
Sweep, Spice Ribbon, Spice Bloom, Crystal Shards, and Sand Vortex.
Load-bearing API names stay untouched.

```text
step 6: rename and recolour five abilities to sand and spice

What: Sand Sweep and Spice Ribbon colours in [files]
What: Spice Bloom, Crystal Shards, Sand Vortex colours in [files]
Why: every ability reads as sand, spice, or amber crystal
Gate: [five ability shots] viewed, each colour distinct,
zero blue water or ice colour
Build: [command and result]
```

## Step 7: worm body in the frame

Scope from r5-06 and r5-07: segmented tube, ring segments, mouth with
teeth rings, spine history, dt safe update, preallocated buffers.

```text
step 7: add procedural sandworm body to the frame

What: segmented tube geometry and ring hide in [files]
What: spine history and per frame mesh upload in [files]
Why: a giant ringed worm carries the ride across the dunes
Gate: [worm behind shot] viewed, rings shade with the sun
Gate: [worm side shot] viewed, mouth and teeth visible,
body follows the path through a turn
Build: [command and result]
```

## Step 8: riding movement, camera, and breach

Scope from r5-10, r5-11, and r5-07: always-riding controller, carve
lean, speed FOV, longer camera arm, Space breach arc, rider planted on
the worm back through the arc.

```text
step 8: convert surf movement to worm riding with breach

What: always-riding controller, boost, brake, carve in [files]
What: camera arm, target height, speed FOV in [files]
What: Space breach arc and landing flag in [files]
Why: steering, speed, and breach feel like riding a huge animal
Gate: [carve shots] viewed, lean matches turn direction
Gate: [breach apex shot] viewed, worm and rider airborne together
Gate: [breach land shot] viewed, landing spray and trench visible
Build: [command and result]
```

## Step 9: spice objectives, props, and compass

Scope from r5-21 and r5-24: glowing spice markers ahead of the rider,
collect radius, score and timer, respawn ahead, compass bearing,
recycled props.

```text
step 9: add spice objectives, props, and compass

What: spice markers, collect check, score, timer in [files]
What: compass strip with spice bearing in [files]
What: rocks, dead trees, marker stones in [files]
Why: the ride gains a goal, a direction, and a lived-in desert
Gate: [spice ahead shot] viewed, compass diamond on the marker
Gate: [spice collect shot] viewed, count and message over live scene
Gate: [props shot] viewed, props grounded with shadows
Build: [command and result]
```

## Step 10: procedural audio and ship gate

Scope from r5-16: WebAudio wind, worm rumble, breach whoosh, spice
chime, M mute. Starts on first user gesture. Guarded when AudioContext
is missing. Ship gate re-shoots the hero POV set on the production
build and verifies the live Vercel URL serves the new build.

```text
step 10: add procedural audio and pass ship gate

What: wind, rumble, breach whoosh, spice chime in [audio file]
What: M mute toggle wired in [files]
Why: speed and breach gain sound with zero audio files
Gate: [production hero shots] viewed on the live build
Gate: live URL fetched, HTTP 200, new build string confirmed
Build: [command and result]
```

## Fix commits between steps

Use this shape for a gate failure fix. Name the failing shot so the
history shows cause and proof side by side.

```text
fix step N: <symptom> in <system>

What: <smallest change, files named>
Why: [failing shot] showed <symptom actually seen>
Gate: [re-shot file] viewed, <symptom gone, scene intact>
Build: [command and result]
```

## Numbering note for CEO

The r5 notes agree on the sequence above: step 1 pristine base, step 2
palette, step 3 title and HUD, step 4 rider and scarf, step 5 trench,
step 6 abilities, step 7 worm, step 8 movement, step 9 objectives,
step 10 audio. One exception: r5-28 numbers its gates one higher, with
pristine baseline as its step 2 and ship gate as its step 10. Pick one
numbering before step 2 lands and keep screenshot names, commit
subjects, and gate reports on that single scheme.
