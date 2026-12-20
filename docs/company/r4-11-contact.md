# Employee 11, Brush and Contact, Round 4

File read line by line: `src/character/snowContact.js`, 280 lines, pristine Snow Flow copy.
Owned later diff per COMPANY.md: trench stamp colour, step 3c, screenshot gate, revert point last green.
This report proposes that diff. It changes zero code.

## Role in one paragraph

SnowContact translates locomotion state into brush stamps on the deformation field, plus spray particles at boot touchdown. The controller owns physics and gait. The deformation field owns the terrain state buffer. This class sits between them and knows both vocabularies: feet, facing, surf blend, carve on one side; radius, depth, berm, compression on the other. Header comment lines 1 to 21 state that separation and name the three writers: footfall, body drag, surf wake.

## Brush signature used by every stamp

From `src/terrain/deformation.js` line 147, for reference while reading the tables below:

`brush(x, z, radius, depth, berm, compression, ice, yaw, elongation, edge)`

Radius is the short-axis radius in metres. Depth and berm are metres of depression and displaced rim mass. Compression and ice are 0 to 1 channel values. Yaw orients the long axis. Elongation is the long-axis multiple of radius. Edge is rim roughness, 0 clean bevel to 1 torn rim. Every stamp in this file passes ice 0.

## Line by line map

### Constants, lines 23 to 34

- `BOOT_WIDTH = 0.10`: short-axis radius, so a print measures 20 cm across.
- `BOOT_ELONG = 1.7`: print length 34 cm. Comment gives the reason: boot plus collapsed snow around it, and enough texels across for rim detail.
- `SURF_WIDTH = 0.30`: groove short-axis radius, 60 cm across before speed widening.
- `SURF_ELONG = 2.6`: groove stamp length 1.56 m before speed widening. Long stamps overlap into a continuous trench.

### Constructor, lines 36 to 64

- Inputs: `character` controller, `field` deformation field, optional `figure` posed skeleton, optional `spray` particle field. Spray and figure default to null.
- Figure is the preferred footfall source. Comment lines 47 to 57: the figure decided where the boot planted and froze the stance foot, so print and boot agree by construction.
- `_sinceSplat = 0` at line 61 is set here and read nowhere else in the file. Dead state. Leave it alone in a small diff.
- `_prevX` and `_prevZ` seed from the character start position, so frame one measures zero travel.

### update(dt), lines 66 to 119

- Lines 71 to 75: frame travel `moved` is the horizontal distance since last frame. Previous position updates every call.
- Line 77: surf writer runs when `ch.surf > 0.02`.
- Line 78: walk writer runs when `ch.surf < 0.98`. Between 0.02 and 0.98 both run, giving a crossfade during surf entry and exit. Walk scales by `1 - surf`, surf scales by `surf`, so the blend weights sum cleanly.
- Lines 82 to 93: footfall loop over two feet. With a figure, a stamp needs `fig.touchdown[i]` true and `ch.stepping` true, and position comes from `fig.plant` x and z. Without a figure, fallback reads controller `footfall`, `footIndex`, and `footPos`.
- Line 97: `impact = min(1.3, 0.35 + speed / 5.4)`. Impact floors at 0.35 standing and caps at 1.3 once speed reaches about 5.13 m/s. Recomputed at stamp time so it matches the plant frame.
- Lines 98 to 114: the boot stamp. Values in the table below.
- Lines 116 to 117: plant height `py` from figure or character, then `_kick` fires spray from the same branch, same frame as the print.

### Footfall stamp, lines 98 to 114

- Position: exact plant point. Radius `BOOT_WIDTH`, yaw `ch.facing`, elongation `BOOT_ELONG`, edge 1.0 for torn boot rims.
- Depth `0.17 + 0.14 * impact`: 0.219 m at impact floor, 0.352 m at cap. Note for later: the comment at lines 101 to 103 says 13 to 27 cm, and the arithmetic gives 22 to 35 cm. Comment and code disagree in the original. Recorded here, untouched.
- Berm `0.10 + 0.08 * impact`: 0.128 m to 0.204 m. Comment lines 105 to 107: displaced mass piling at the rim makes the print read as moved snow.
- Compression 0.9 flat: trodden snow is dense, near saturation in one stamp.

### _kick(x, y, z, impact), lines 121 to 164

- Guards: returns with no spray field, returns below speed 0.4.
- Forward vector from facing: `fx = sin(facing)`, `fz = cos(facing)`, lines 138 to 139.
- Grain count `n = 6 + ((impact * 14) | 0)`: 10 grains at impact floor, 24 at cap.
- Per grain: random spread 0.9, up velocity 0.9 to 2.8, backward velocity `0.5 + random * 1.6 * impact`. Spray goes up and backward, heel scoop behaviour per comment lines 128 to 130.
- 22 percent of grains are clods: smaller size range, shorter life range, 1.25 times up velocity, flagged 1 in the last emit argument.
- Emit position jitters within about 9 cm of the plant, 3 to 8 cm above ground. Velocity inherits 0.25 of character velocity.
- Colour of these grains lives in the spray system, employee 20 territory. This file sets motion, size, life, and clod flag only.

### _walk(dt, moved), lines 166 to 200

- Guard: returns below speed 0.25, so standing still digs zero hole.
- `w = 1 - ch.surf` crossfade weight, line 174.
- `k = min(moved, 0.35)`, line 180. Stamp strength scales with distance travelled, giving equal depth per metre across speeds and frame rates. The cap stops a teleport or hitch frame from stamping one huge scuff. `dt` arrives as a parameter and goes unused in the body, by design per comment lines 175 to 179.
- One stamp per frame at character position: radius 0.22, elongation 1.5, so 44 cm across and 66 cm long. Yaw is facing. Edge 0.85.
- Depth `0.20 * k * w`, berm `0.22 * k * w`, compression `0.8 * k * w`. Per-frame values stay small and accumulate over overlapping frames.
- Comment lines 181 to 188 records two tuned decisions: compression stays below saturation so boot prints still darken on top of the scuff, and the scuff stays shallower and narrower than the prints it links.

### _surf(dt, moved), lines 202 to 279

- `speedK = min(1, speed / 6)`, line 217. Wake strength ramps with speed and saturates at 6 m/s. Below speedK 0.05, roughly 0.3 m/s, the writer returns, so coasting to a stop digs zero pit.
- `k = min(moved, 0.6) * surf * speedK`, line 220. Distance scaled like the walk scuff, with a higher per-frame cap. Zero or negative k returns. `dt` again goes unused.
- `fast = clamp((speed - 6) / 12, 0, 1)`, line 226. Zero at 6 m/s, one at 18 m/s. Past trench depth saturation, extra speed feeds width and walls.
- Right vector from yaw, lines 228 to 230: `rx = cos(yaw)`, `rz = -sin(yaw)`.
- Groove centre offsets toward the lean by `carve * 0.12` m along the right vector, lines 235 to 237. The board rides the inside edge in a turn.
- Groove stamp, lines 239 to 249: radius `SURF_WIDTH * (1 + 0.35 * fast)`, 0.30 to 0.405 m. Depth `1.20 * k`. Berm `0.30 * k`. Compression `4.0 * k`, far past the 0 to 1 channel range per stamp accumulation, so the trench floor packs hard and saturates fast. Elongation `SURF_ELONG`. Edge 0.55, a cleaner cut than a boot.
- Berm weights, lines 260 to 262: `outside = min(1, abs(carve))`, `sideL = 0.5 + carve * 0.5`, `sideR = 0.5 - carve * 0.5`. Weights sum to 1. Straight running splits evenly. Full carve sends everything to one side. Comment lines 252 to 259: carve positive means turning right, thrown mass lands on the left, and `src/vfx/surfWake.js` resolves sides from the same sign so airborne wave and ground mark agree. That sign agreement is a cross-file invariant with employee 19.
- Berm offset `off = SURF_WIDTH * (1.5 + 0.5 * fast)`, line 264: 0.45 to 0.60 m each side of centre.
- Throw strength `throwK = 0.75 * k * (0.55 + 0.9 * outside) * (1 + 0.5 * fast)`, line 265. Carving and speed both raise thrown mass.
- Two berm stamps, lines 267 to 278: radius `SURF_WIDTH * 0.95` (0.285 m), depth 0, compression 0, berm `throwK * side * 2.0`, elongation `SURF_ELONG * 0.8` (2.08), edge 1.0. Pure raised mass, rough rim. Straight running gives each side `throwK` after the times 2 cancels the 0.5 weight. Full carve gives the outside `2 * throwK` and the inside zero.

## Brush map, all five stamps

| Stamp | Lines | Radius | Depth | Berm | Compression | Ice | Yaw | Elong | Edge |
|---|---|---|---|---|---|---|---|---|---|
| Boot print | 98 to 114 | 0.10 | 0.17 + 0.14 impact | 0.10 + 0.08 impact | 0.9 | 0 | facing | 1.7 | 1.0 |
| Walk scuff | 189 to 199 | 0.22 | 0.20 k w | 0.22 k w | 0.8 k w | 0 | facing | 1.5 | 0.85 |
| Surf groove | 239 to 249 | 0.30 to 0.405 | 1.20 k | 0.30 k | 4.0 k | 0 | facing | 2.6 | 0.55 |
| Berm left | 267 to 272 | 0.285 | 0 | throwK sideL 2 | 0 | 0 | facing | 2.08 | 1.0 |
| Berm right | 273 to 278 | 0.285 | 0 | throwK sideR 2 | 0 | 0 | facing | 2.08 | 1.0 |

Per-frame stamp count: walk mode 1 scuff plus up to 2 prints, surf mode 3 trench stamps, blend zone up to 4 continuous stamps plus prints. Zero allocation: plain numbers into the field staging array, header line 20.

## Invariants to protect in any diff

1. Distance scaling in `_walk` and `_surf`. Depth per metre stays constant across frame rate and speed. Any change to k caps changes trench depth everywhere at once.
2. Carve sign agreement with surfWake, lines 252 to 262. Flip one side alone and spray and scar split apart.
3. Walk compression below saturation, so prints read on top of the scuff trail.
4. Speed guards: walk 0.25, kick 0.4, surf speedK 0.05. These stop pits under a standing or stopped character.
5. Figure-first footfall source. Print under boot by construction.
6. Ice 0 on all five stamps. Already correct for sand, zero change needed there.

## Later trench stamp proposal, step 3c

### Key finding first

This file contains zero colour values. Trench colour on screen comes from the terrain shader reading the depth, berm, and compression channels these stamps write. That shader work belongs to employee 9 (sand palette) and employee 10 (deformation buffer), with wake colours at employee 19. The owned diff here is therefore stamp channel values: the numbers that feed trench colour and shading. Compression is the main colour lever in this file, depth and berm drive shading through surface shape.

### Step zero at 3c: change nothing, take the screenshot

After step 2 palette and employee 19 wake colours land, run the original stamp values on sand and screenshot straight surf, hard carve each way, surf stop, and walk trail. Packed trench floor at compression 4.0 k saturates quickly, so the trench may already read as darker packed sand with zero edits here. A zero diff with a green screenshot is the best outcome and matches the round 4 rule: playable first, small diffs only.

### Trial list, only if the screenshot shows a problem

One value per commit, screenshot gate each, revert to last green on any render break. Order matters, colour lever first:

1. Trench floor reads flat and over-dark: groove compression `4.0 * k` to `3.0 * k`, line 244. Floor still saturates under accumulation, with a softer gradient at trench edges. Trench floor reads invisible against sand: check employee 9 shader mapping first, since raising 4.0 higher adds little once saturated.
2. Berm walls look like carved snow ridges: `throwK` factor `0.75` to `0.60`, line 265. Sand walls slump lower than snow walls. If walls then look thin, widen berm radius factor `0.95` to `1.05` at lines 269 and 275 as its own trial, lower and wider reading as slumped sand.
3. Trench looks too deep and sharp for sand: groove depth `1.20 * k` to `1.00 * k`, line 242. Keep berm 0.30 k unchanged in that trial so one variable moves.
4. Trench rim looks too clean: groove edge `0.55` to `0.75`, line 248. Crumbling sand rim, closer to the boot value 1.0.

### Parked, outside trench scope

- Boot print depth and berm (lines 104 and 108) suit deep snow. Sand prints run shallower. That is a separate later diff with its own screenshot, after the trench reads right. The comment versus arithmetic mismatch at lines 101 to 104 gets fixed in that same pass, once values are chosen.
- Kick grain counts and clod ratio stay frozen. Sand spray colour is employee 20.
- Worm trench stamps stay out of this file. Employee 23 builds the worm as an added module and employee 24 owns riding. If a worm mark reuses this pattern later, it scales the groove plus berm trio in its own module and leaves character stamps at character scale.
- `_sinceSplat` dead state stays. Removing it is churn with zero visual payoff.

### Screenshot checklist for the 3c gate

- Straight surf run: continuous trench, even berms, floor colour distinct from loose sand.
- Hard carve left and right: heavy berm on the outside each time, matching spray side.
- Surf to stop: no pit at the stopping point.
- Walk trail after surfing: prints still readable over the scuff, trench from the run still visible behind.
- Blend zone entry and exit: no double-depth band where walk and surf stamps overlap.
