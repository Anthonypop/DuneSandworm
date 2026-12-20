# Dept F1: Screenshot Gate Checklists, Steps 2 to 10

Owner: Dept F, QA and Screenshot. Scope: gate checklists only. This note
changes no game code and passes no gate by itself.

Baseline: Step 1 passed in Anthony Chrome on Dec 20, 2026, 18:41 to
18:43 HKT. The snow scene renders, W moves downhill with a track, and the
camera follows. Green base commit: 25e6800, per COMPANY.md. Every step
below builds one system at a time on top of the last green gate.

## Rules for every gate

- [ ] Entry: the previous gate is green and its screenshots are saved.
- [ ] One system changes per step. A second system waits for its own step.
- [ ] Capture real player POV shots in Anthony desktop Chrome, or parent
      driving that Chrome. Title and fallback shots may run on the VM.
- [ ] The VM has no WebGPU adapter. A VM shot can prove title, boot, and
      fallback screens. Ride POV proof still needs Anthony Chrome.
- [ ] Save PNGs under `screenshots/` with the step name in the file name,
      for example `screenshots/step02-sand-ride.png`.
- [ ] View every PNG at full size. List visual bugs actually seen.
- [ ] Fix, re-shoot the same framing, and view the new PNG before passing.
- [ ] Keep one shot in the same framing as the previous gate, so the only
      visible change is the system under test.
- [ ] Record with each gate: date and time HKT, build or commit, URL,
      browser, quality preset, URL params, and the verdict.
- [ ] Default preset is Medium. Add one Low shot and one High shot at
      Steps 9 and 10, plus any step that adds a costly effect.
- [ ] Useful hooks already in the game: `?shot=1` auto-rides,
      `?shot=boost` auto-rides with sprint, `?debug=1` shows the F2 debug
      panel, `?safe=1` forces original Snow Flow sun, exposure, and post
      values with worm, props, and objectives hidden.
- [ ] A black or near-black frame fails the gate at once. Check the F2
      panel for adapter, sun, exposure, camera, rider, ground height,
      fps, and last error, then compare against `?safe=1`.
- [ ] UI alone never counts as playable. HUD numbers moving over a black
      scene is a fail, per the Round 3 black scene evidence.
- [ ] Code inspection, build success, and WGSL compiling support a gate.
      The screenshot looking right passes the gate.

## Step 2: Sand palette conversion

System: palette values only. Terrain, sky, and post colour values move
from snow to sand. Geometry, movement, and systems stay as Step 1.

Shots:

- [ ] `step02-title.png`: title screen after boot settles.
- [ ] `step02-sand-ride.png`: `?shot=1` ride POV, several seconds in,
      track visible behind the rider.
- [ ] `step02-sand-crest.png`: ride POV looking along a dune crest, sun
      and horizon in frame.
- [ ] `step02-sand-trench.png`: close POV on the track and trench walls.
- [ ] `step02-debug.png`: same ride framing with `?debug=1`, F2 panel open.

Pass checks:

- [ ] Sand reads warm gold across lit faces, shadow faces, and distance.
- [ ] No blue snow tint remains on terrain, track, spray, or horizon.
- [ ] Sky, haze, and horizon sit in the same warm family as the sand.
- [ ] Crest lines, slip faces, and ripples stay readable at ride speed.
- [ ] Trench floor shows warm compressed colour, with spice flecks if the
      palette step includes them.
- [ ] Exposure holds detail in bright crests and shaded hollows at once.
- [ ] W still moves downhill, the track still forms, camera still follows.
- [ ] Title text stays readable over the new backdrop.

Fail signs: grey or pink sand, blown white crests, muddy brown hollows,
blue shadows, banding in the sky gradient, any black frame.

## Step 3: Sky, sun, and post grade

System: desert sun, dust haze, warm horizon, filmic grade, bloom.
Palette from Step 2 stays fixed during this step.

Shots:

- [ ] `step03-sun.png`: ride POV with the sun disc in frame.
- [ ] `step03-horizon.png`: ride POV across open dunes to the horizon.
- [ ] `step03-backlit.png`: ride POV looking toward the sun, rider and
      spray backlit.
- [ ] `step03-shade.png`: ride POV on a shaded slip face.
- [ ] `step03-debug.png`: `?debug=1` shot showing sun and exposure values.

Pass checks:

- [ ] Sun disc glows warm, with a clean edge and no square halo.
- [ ] Dust haze softens distance and keeps far dunes visible.
- [ ] Horizon blends sky into sand with no hard seam or colour step.
- [ ] Backlit spray and scarf rim light read warm, with no white blowout.
- [ ] Shaded faces keep shape and detail, with no crushed black areas.
- [ ] Bloom touches spice glow and sun only. Sand sparkle stays grain
      sized and never becomes a glitter carpet.
- [ ] Vignette and grain stay subtle at the frame edges.

Fail signs: white sun blob, orange fog wall, visible gradient bands,
halo rings around the rider, grey haze, black frame.

## Step 4: Worm body

System: procedural segmented worm. Ring segments, spine following the
rider path, open mouth with teeth rings at the head.

Shots:

- [ ] `step04-worm-behind.png`: player POV from behind, full worm length
      and rider in frame.
- [ ] `step04-worm-side.png`: side POV via mouse look, worm profile,
      head, and mouth visible.
- [ ] `step04-worm-turn.png`: ride POV mid carve, spine bending with the
      turn.
- [ ] `step04-worm-head.png`: close POV on head, mouth, and teeth rings.
- [ ] `step04-worm-shadow.png`: ride POV showing worm shadow on sand.

Pass checks:

- [ ] The worm reads huge against the rider and the dunes.
- [ ] Ring segments follow the spine with no gaps, twists, or flips.
- [ ] Body undulates while riding and settles cleanly in a straight run.
- [ ] Head steers into turns ahead of the body, with no lag or snap.
- [ ] Mouth stays open, teeth rings read at distance, interior stays dark.
- [ ] Hide shading shows dust coating, sun rim, and segment relief.
- [ ] Shadow grounds the body on the sand, with no floating edge.
- [ ] The rider stays planted on the worm back through carves.

Fail signs: tube clipping through dunes, segment seams opening in turns,
mouth collapsing, teeth z-fighting, body sliding sideways over the sand.

## Step 5: Rider and scarf

System: stillsuit rider, hood, maker hooks look, long flowing scarf from
the Verlet cloth panels.

Shots:

- [ ] `step05-rider-behind.png`: player POV, rider stance on the worm.
- [ ] `step05-rider-side.png`: side POV, full figure and scarf stream.
- [ ] `step05-scarf-speed.png`: `?shot=boost` POV, scarf at full speed.
- [ ] `step05-scarf-slow.png`: slow ride POV after braking with S.
- [ ] `step05-rider-backlit.png`: rider and scarf against the sun.

Pass checks:

- [ ] Stance reads as standing and riding, feet planted on the worm.
- [ ] Stillsuit palette reads dark against sand, with spice orange accents.
- [ ] Hood and panel contrast read at player camera distance.
- [ ] Scarf streams behind at speed and drapes with weight at slow speed.
- [ ] Cloth stays stable through carves, boost, and braking, with no
      jitter, stretching spikes, or self clipping through the rider.
- [ ] Backlit scarf shows warm translucency at the edges.

Fail signs: rider floating or sunk into the worm, scarf snapping through
the body, cloth exploding on a turn, figure lost against dark sand.

## Step 6: Movement, camera, and breach

System: always riding, W boost, S brake, Shift sprint, Space breach with
airborne arc and landing, carving turns, speed FOV, camera arm and target
tuned for a huge worm.

Shots:

- [ ] `step06-ride.png`: `?shot=1` cruise POV.
- [ ] `step06-boost.png`: `?shot=boost` POV at sprint speed.
- [ ] `step06-carve.png`: hard A or D carve POV, lean visible.
- [ ] `step06-breach-rise.png`: Space breach, worm leaving the sand.
- [ ] `step06-breach-peak.png`: breach peak, full arc over the dune.
- [ ] `step06-landing.png`: landing frame, spray and trench reforming.
- [ ] `step06-zoom.png`: mouse wheel zoomed out, worm and rider framed.

Pass checks:

- [ ] Speed feels huge, with FOV widening smoothly under boost.
- [ ] Carving leans the rider and bends the worm spine together.
- [ ] Breach arc lifts worm and rider as one, head leading.
- [ ] Landing lands on the slope with spray, shake, and a fresh trench.
- [ ] Camera follows through breach and landing with no clipping into
      sand, worm, or rider.
- [ ] Mouse look and zoom stay smooth, with no snap back on release.
- [ ] Slope speed reads in frame: faster downhill, slower uphill.

Fail signs: camera under the terrain, rider separating from the worm in
the air, breach with no arc, landing bounce or freeze, FOV pulsing.

## Step 7: Particles, wake, and abilities

System: sand spray curtain, dust trail, trench wake walls, and the five
abilities: 1 Sand Sweep, 2 Spice Ribbon hold, 3 Spice Bloom, 4 Crystal
Shards, 5 Sand Vortex.

Shots:

- [ ] `step07-spray.png`: boost POV, spray curtain behind the worm.
- [ ] `step07-wake.png`: ride POV looking back at trench walls and berms.
- [ ] `step07-ability1-sweep.png`: Sand Sweep mid cast.
- [ ] `step07-ability2-ribbon.png`: Spice Ribbon while holding 2.
- [ ] `step07-ability3-bloom.png`: Spice Bloom eruption.
- [ ] `step07-ability4-crystals.png`: Crystal Shards in amber.
- [ ] `step07-ability5-vortex.png`: Sand Vortex at full size.

Pass checks:

- [ ] Spray reads as lit sand grains, denser at speed, warm in sun.
- [ ] Trench walls hold shape, then slump and refill behind the worm.
- [ ] Each ability has a clear sand or spice identity in one frame.
- [ ] No blue water or ice look remains in any ability.
- [ ] Spice glow blooms without washing out the rider or HUD.
- [ ] Particles never hide the rider, worm head, or the path ahead.
- [ ] Frame rate holds on Medium during vortex plus spray together.

Fail signs: white snow spray, square particle sprites, trench walls
popping in, ability effects reading as water, full screen white flash.

## Step 8: Title, HUD, objectives, props, compass

System: title screen, HUD, spice bloom objectives, world props, compass
strip. Gameplay systems from Steps 2 to 7 stay fixed.

Shots:

- [ ] `step08-title.png`: title screen, quality picker, controls card.
- [ ] `step08-hud.png`: ride POV with speed, spice count, timer, abilities.
- [ ] `step08-spice.png`: ride POV approaching a glowing spice bloom.
- [ ] `step08-collect.png`: collect moment, counter pulse, message shown.
- [ ] `step08-compass.png`: ride POV with compass pointing off centre.
- [ ] `step08-props.png`: ride POV passing rocks, dead trees, marker stones.
- [ ] `step08-restart.png`: R restart, fresh run state on screen.

Pass checks:

- [ ] Title reads SANDWORM with tagline, click to ride prompt, and quality
      picker showing Low, Medium, High with Medium selected by default.
- [ ] HUD stays minimal, serif and thin rules, readable at ride speed.
- [ ] Spice marker reads at distance and the compass points true.
- [ ] Collecting updates count and timer, with a clear message.
- [ ] Props sit in the sand with contact shadow, recycle with no pop in
      near the rider, and keep the sand and rock palette.
- [ ] Restart resets score, timer, and position cleanly.
- [ ] No em dashes and no snow words in any visible UI text.

Fail signs: HUD covering the worm, compass pointing away from the marker,
props floating, title text clipped at common window sizes, stale counter
after restart.

## Step 9: Settings, touch, audio cues, performance

System: F1 settings overlay, quality presets, touch controls, mute and
restart keys, frame budget on Medium. Audio itself needs ears, so this
gate checks its visible cues and records a listening check by Anthony.

Shots:

- [ ] `step09-overlay.png`: F1 overlay open over the ride.
- [ ] `step09-low.png`: `?shot=1` ride POV on Low.
- [ ] `step09-medium.png`: same framing on Medium.
- [ ] `step09-high.png`: same framing on High.
- [ ] `step09-touch.png`: touch device or emulation, on-screen buttons.
- [ ] `step09-fallback.png`: no WebGPU screen, plain next steps shown.
- [ ] `step09-debug.png`: `?debug=1` shot with fps and preset visible.

Pass checks:

- [ ] Overlay toggles with F1, sliders move, labels use desert words.
- [ ] Low, Medium, High each render the same scene with no black frame,
      and detail steps up in the right order.
- [ ] Medium holds a playable frame rate in Anthony Chrome, fps recorded.
- [ ] Touch buttons steer, boost, brake, and breach, clear of the HUD,
      inside safe areas. Desktop shows no touch buttons.
- [ ] M mutes and unmutes, R restarts, Esc releases the mouse.
- [ ] Fallback screen names the failing stage and the next step in plain
      words, with the Low quality reload path visible.
- [ ] Listening check recorded: wind, rumble, breach whoosh, spice chime.

Fail signs: preset switch needing a second reload with no note, overlay
stuck open, touch buttons over the compass, fallback screen blank or
technical, fps collapsing on Medium.

## Step 10: Pre-ship production set

System: production build on the live Vercel URL. No new features. This
gate re-shoots the full set against the shipped build.

Shots, all from the live URL in Anthony Chrome:

- [ ] `step10-title.png`: title screen on first load.
- [ ] `step10-ride.png`: `?shot=1` ride POV.
- [ ] `step10-boost.png`: `?shot=boost` POV.
- [ ] `step10-worm-side.png`: side POV, worm, rider, scarf together.
- [ ] `step10-breach.png`: breach peak.
- [ ] `step10-ability.png`: one ability mid cast, spice glow visible.
- [ ] `step10-hud.png`: HUD with spice collected and timer running.
- [ ] `step10-low.png` and `step10-high.png`: same ride framing, both presets.
- [ ] `step10-fallback.png`: fallback screen check.

Pass checks:

- [ ] Every earlier gate still looks right in the production build.
- [ ] Live URL serves the new build, checked by a changed string or title.
- [ ] Build passes, console shows no errors during the shot run.
- [ ] README controls match the game, credits intact, play link live.
- [ ] Anthony plays one full run: ride, carve, breach, collect, restart.
- [ ] Verdict recorded with commit, live URL, date, and shot file names.

Fail signs: live site serving the old build, any black frame, console
errors on load, controls in README differing from the game, a gate that
passed locally failing on the live URL.

## Gate log template

Copy one block per gate into the step report.

```text
Step:
Date and time HKT:
Build or commit:
URL and params:
Browser and quality preset:
Shots saved:
Bugs seen in shots:
Fixes made:
Re-shot and viewed: yes or no
Verdict: pass or fail
Next step unlocked:
```

## Sources read for this note

- `COMPANY.md`: architecture decisions, screenshot gates, Round 3 black
  scene evidence, Round 5 expansion, Step 1 pass, green base commit.
- `PROGRESS.md`: screenshot gate status, VM WebGPU adapter limit.
- `README.md`: controls, quality presets, browser needs.
- `src/main.js`: `?shot`, `?debug=1`, `?safe=1`, F2 panel hooks.
- `scripts/screenshot.mjs`: existing gate names and capture flow.
- Peer notes `r5x-f04-deploy.md` and `r5x-f07-browser-matrix.md` for
  Dept F format.
