# Employee 28, QA Visual, Round 2

Scope: player facing text in index.html, src/game/hud.js, src/game/compass.js,
src/game/touch.js, src/ui/overlay.js, src/core/loading.js. Controls checked
against src/core/input.js. Read only pass. This report is the only file touched.

Snapshot note: round 2 owners were editing these files during the pass.
Line numbers below match the files at 18:25 HKT, Dec 20, 2026. Recheck line
numbers at integration time. Wording quotes stay valid either way.

## Headline results

- Em dashes: zero found. En dashes: zero found. Grep covered all six files.
- Snow and water words in player facing text: zero found. Every hit sits in
  a code comment, a lookup key, or a code field name. Detail in item 7.
- Controls card: mostly accurate. Arrow keys and the backtick key work in
  code and stay missing from the card. Ability 2 needs a hold hint.
- One grammar break waits on the failure screen. Detail in item 4.

## Issues for the CEO, with exact fix text

### 1. Arrow keys work and stay off the controls card. Severity: medium

- File: index.html, lines 770 to 772.
- Code truth: src/core/input.js lines 192 to 195 map ArrowUp, ArrowDown,
  ArrowRight, ArrowLeft beside W, S, D, A.
- Card today lists W, S, A, D only.
- Exact fix, replace lines 770 to 772 with:

```html
<div><dt><kbd>W</kbd> <kbd>↑</kbd></dt><dd>Boost</dd></div>
<div><dt><kbd>S</kbd> <kbd>↓</kbd></dt><dd>Brake</dd></div>
<div><dt><kbd>A</kbd> <kbd>D</kbd> <kbd>←</kbd> <kbd>→</kbd></dt><dd>Steer the worm</dd></div>
```

### 2. Backtick opens settings and stays off the card. Severity: low

- Files: index.html line 778, src/ui/overlay.js line 135.
- Code truth: src/core/input.js line 129 toggles the overlay on F1 and
  Backquote.
- Exact fix in index.html line 778:

```html
<div><dt><kbd>F1</kbd> <kbd>`</kbd></dt><dd>Settings</dd></div>
```

- Exact fix in src/ui/overlay.js line 135, header text becomes:
  `F1 or backtick to close`

### 3. Ability 2 is a held cast. No screen says hold. Severity: medium

- Files: src/game/hud.js line 322, index.html line 777,
  src/game/touch.js line 566.
- Code truth: src/core/input.js keeps spellHeld2 true while key 2 stays
  down, and the spell system polls that held flag. A quick tap gives a
  short Ribbon. Holding gives the full cast.
- Exact fix in src/game/hud.js line 322: `['2', 'Spice Ribbon (hold)'],`
- Exact fix in index.html line 777:
  `<div><dt><kbd>1</kbd> to <kbd>5</kbd></dt><dd>Sand abilities, hold 2</dd></div>`
- Exact fix in src/game/touch.js line 566, aria label gains a hold hint
  for ability 2 only:
  `"Cast " + ABILITY_NAMES[n - 1] + ", ability " + n + " of 5" + (n === 2 ? ". Hold for a longer Ribbon" : "")`

### 4. Failure stage line breaks grammar for one boot stage. Severity: medium

- File: src/core/loading.js line 276.
- Text today: `"It stopped while " + lastStage + "."`
- Most stage labels read fine after "while", for example "building the
  desert". One label reads broken: "It stopped while first frames of sand."
- Exact fix for line 276:
  `stage.textContent = "It stopped at this stage: " + lastStage + ".";`
- The slow stage note at line 131 already uses a colon and reads fine.

### 5. One hyphen missing in the overlay preset hint. Severity: low

- File: src/ui/overlay.js line 215.
- Exact fix, full replacement string:
  `"One tap sets many sliders at once. The lit button is active. Drag any slider after to fine-tune."`

### 6. Two overlay labels carry faint water and ice echoes. Severity: low

- File: src/ui/overlay.js line 570: `waterDepthTint: "Spice pool depth"`.
  Pool hints at water. Exact fix: `waterDepthTint: "Spice sheen depth",`
- File: src/ui/overlay.js line 586: `freezeTime: "Freeze time"`.
  Freeze hints at ice. Exact fix: `freezeTime: "Hold time still",`
- Crystal shine at line 572 stays. Crystal Shards is ability 4, so crystal
  words belong in this game.

### 7. Snow words found, all safe, zero player facing. Severity: info

- src/ui/overlay.js lines 631 to 638: Snow, Snow-surf, Spells, Spell light,
  Spell spray, Water depth, SSR (ice), Sastrugi. These sit on the left side
  of a rename map. Players see Sand, Sand ride, Abilities, Ability light,
  Ability spray, Spice depth, Crystal shine, Wind ripples. Keep the map.
  It guards against older saved labels.
- src/game/touch.js lines 21 and 25: the words spell system appear inside
  code comments. Players never see them.
- src/ui/overlay.js line 470: c.surf is a code field. The readout word
  players see is ride. Correct as shipped.

### 8. Right mouse button sets a flag nothing reads. Severity: info

- Code truth: src/core/input.js line 106 sets input.surf on right mouse
  down. A search across src found zero readers of input.surf. Riding runs
  always on in the controller.
- The controls card correctly leaves the right mouse button out. Adding a
  row today would promise a control that does nothing.
- CEO call: remove the dead flag, or wire it to a real effect and add a
  card row in the same change.

### 9. Touch Boost label undersells the button. Severity: low

- File: src/game/touch.js line 439, apply logic near line 336.
- Code truth: touch Boost gives forward thrust plus sprint, matching W plus
  Shift. The label says Boost only.
- Exact fix: keep the visible label Boost, change the aria label argument
  from `"Boost"` to `"Boost and sprint"`.
- Touch coverage gaps, for the record: touch players get steer, boost,
  brake, breach, and a cycling ability button. Mute, restart, settings,
  look, and zoom have no touch buttons. Labels on the existing buttons all
  match their behaviour. Left, Right, Boost, Breach, Brake, Ability, plus
  the next ability name and number, all read plain and true.

### 10. Compass speaks to eyes only. Severity: low

- File: src/game/compass.js line 118 sets aria-hidden true on the root.
  Heading letters N, NE, E, SE, S, SW, W, NW at lines 53 to 60 and the
  distance label in metres or kilometres read well on screen.
- Screen reader players get zero compass information. A live region would
  chatter every frame, so keep aria-hidden. Optional exact fix: give the
  root `role="img"` and `aria-label="Compass. Follow the orange diamond to the nearest spice."`
  and drop aria-hidden.

### 11. Ride hint skips steering. Severity: low, optional

- File: index.html line 738: "Click to ride · W boost · Space breach".
- True words, and short. Steering is the first thing a new rider needs.
- Exact fix, if width allows on small screens:
  `Click to ride &nbsp;·&nbsp; A and D steer &nbsp;·&nbsp; W boost &nbsp;·&nbsp; Space breach`
- The hint uses nowrap, so check a narrow phone width before shipping the
  longer line.

## Controls accuracy table

Checked against src/core/input.js at snapshot time.

- W boost, index.html line 770: true. W drives forward thrust.
- S brake, line 771: true.
- A and D steer, line 772: true, arrows missing, see item 1.
- Mouse look around, line 773: true after the click that locks the pointer.
  The hint at line 738 covers the click.
- Shift sprint, line 774: true, both Shift keys work.
- Scroll zoom camera, line 775: true, wheel handler in input.js.
- Space breach the sand, line 776: true.
- Keys 1 to 5 sand abilities, line 777: true, hold hint missing, item 3.
- F1 settings, line 778: true, backtick missing, item 2.
- M mute sound, line 779: true. HUD line 522 flips Sound on and Sound off
  to match.
- R restart run, line 780: true.
- Esc release mouse, line 781: true through the browser pointer lock exit.
  input.js carries zero Esc handling, and the browser does the work.
- HUD ability names, src/game/hud.js lines 321 to 325: Sand Sweep, Spice
  Ribbon, Spice Bloom, Crystal Shards, Sand Vortex. Match the company plan
  and the touch names at src/game/touch.js lines 52 to 56.
- HUD labels Spice, Time, Speed with km/h, Abilities: plain and true.
  The centre message text comes from callers outside this scope.

## Text checked and clean

- index.html: title SANDWORM, eyebrow "The deep desert awaits", tagline
  "Ride the great worm across endless dunes. Gather spice. Breach the
  sand.", quality note at line 764, and the static fallback steps at lines
  790 to 797. The fallback text matches the loading.js steps in meaning.
  loading.js rebuilds that panel at fail time, so the static copy serves
  the case where the module script itself fails to load. Keep both.
- src/core/loading.js: slow stage note, Low quality escape wording,
  "Still stuck? Try these steps, in order:", and the ready line
  "the desert is ready · 100%" all read plain. Lowercase ready line matches
  the lowercase stage labels. Keep.
- src/ui/overlay.js: header, intro line, preset words Low fastest, Medium
  balanced, High prettiest, group names, group hints, and slider labels
  all read desert plain. British spelling stays consistent, for example
  Colour curve and Sand colour.
- src/game/compass.js: heading readout and distance units read clean.
- src/game/touch.js: button labels and ability names read clean.

## Evidence and limits

- Grep sweeps: em dash and en dash characters across all six files, zero
  hits. Snow, ice, water, frost, winter, ski, surf, spell, magic, glacier,
  powder, avalanche, sastrugi as whole words: hits listed in item 7 only.
- Screenshot viewed: screenshots/27-gate-title.png from round 1. Title,
  tagline, quality picker, and controls card rendered as written, zero
  stray snow words, zero dash punctuation. Round 2 title and fallback
  screenshots belong to employee 27 and had yet to land at snapshot time,
  so round 2 visual confirmation stays open until those shots exist.
- Ride POV text, HUD and compass over live dunes, still needs Anthony
  desktop Chrome, per the company screenshot gates. The VM has no WebGPU
  adapter.
- Files changed under this pass as round 2 owners worked. Quotes above come
  from the 18:25 HKT snapshot. A fresh grep at integration time closes the
  loop.
