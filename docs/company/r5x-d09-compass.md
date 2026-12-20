# D9 Compass design: compass strip spec

Dept D, World and Art. Note only. No code changed.
Owner for any code change: Employee 24, `src/game/compass.js`.
Wiring owner: CEO, `src/main.js`.

## 1. Job in one line

Show current heading and the way to the nearest spice bloom in one glance,
while the rider keeps eyes on the dunes and hands on steering.

The strip answers two questions only:

1. Which way am I facing?
2. Which way do I turn for the nearest bloom, and how far is it?

Score, time, speed, and abilities stay in the HUD. The compass carries no
extra counters, menus, or buttons.

## 2. Current state read from the tree

- `src/game/compass.js` already ships a top centre strip, width
  `min(460px, 74vw)`, `z-index: 40`, `pointer-events: none`, safe area top
  offset, serif type, sand and spice palette.
- `src/main.js` wires it each frame with
  `compass.update(character.facing, objectives.nearestBearing, objectives.nearestDistance)`.
- `src/game/objectives.js` supplies the nearest bloom bearing and horizontal
  distance in metres.
- Prior notes: `24-compass.md`, `r2-24-compass.md`, `r5-24-compass.md`.
  This spec locks the design those rounds built and lists small refinements
  for the owner. It asks for no API break.

## 3. Anatomy

```text
                    NE 045 deg
        .      |      N       |      .
   -----+------+------v-------+------+-----
        W     NW      <>      NE     E
   -----+------+------+-------+------+-----
                         [ 128 m ]
```

Reading order, top to bottom:

1. Heading readout: point name plus three digit degrees, for example
   `NE 045` with a degree mark. Small, centred, quiet.
2. Top rule: 1 px gradient line, brightest at centre.
3. Label row: N, NE, E, SE, S, SW, W, NW sliding past centre.
4. Tick row: minor ticks every 15 degrees, taller ticks on each 45 degree
   point.
5. Centre caret: fixed spice triangle on the top rule plus a short hairline.
   The world slides. The caret stays still.
6. Spice marker: glowing diamond on the tick row, with halo and a thin
   vertical beam so it reads over bright sand and pale sky.
7. Distance pill: below the strip, tracking the marker, ink fill with spice
   border and hot spice digits.
8. Bottom rule: 1 px gradient line, dimmer than the top rule.
9. Behind arrow: small side arrow beside a pinned marker, pointing toward
   the turn. Hidden in every other state.

## 4. Layout values

| Part | Spec |
|---|---|
| Position | Fixed, top centre, `left: 50%`, centred by transform |
| Top offset | `calc(10px + env(safe-area-inset-top, 0px))` |
| Width | `min(460px, 74vw)` on desktop and tablet |
| Narrow screens | Keep 74vw under 560 px viewport width until a POV shot proves HUD crowding. The strip must clear touch buttons and side HUD text in the shot. |
| Strip height | 48 px for the ruled band, plus 20 px top padding for the heading readout |
| Distance pill top | 74 px from root top, so it clears the bottom rule |
| Edge pad | 16 px kept clear at each end for a clamped marker |
| Layer | `z-index: 40`, below boot and title layers, above canvas |
| Input | `pointer-events: none`, `user-select: none`, `aria-hidden: true` |
| Visibility fade | 300 ms opacity and visibility transition via `setVisible` |

The strip sits in the sky band in normal ride framing. It must stay readable
against bright sky, pale dune crests, dust haze, and the dark ink wash of
its own backdrop. Contrast comes from ink shadow plus the soft ink wash
behind the band, with edge fade masks at both ends.

## 5. Type and colour

Palette locks to the company UI rule: sand, ink, spice orange.

| Token | Value | Use |
|---|---|---|
| Sand | `#f2e2ba` | Cardinal labels, centre heading |
| Sand dim | `rgba(242, 226, 186, 0.62)` | Intercardinal labels, minor ticks |
| Spice | `#ff7d1f` | Caret, North label, marker core, rules at centre |
| Spice hot | `#ffc06a` | Marker highlight, distance digits |
| Marker deep | `#d95d08` | Marker gradient foot |
| Ink wash | `rgba(24, 16, 8, 0.55)` class values | Band backdrop, distance pill fill |
| Ink shadow | `0 1px 3px rgba(10,6,2,0.95)` plus soft second shadow | All label text |

Type:

- Family: Georgia, Iowan Old Style, Times New Roman, Times, serif.
- Cardinal labels N, E, S, W: 15 px, weight 700.
- Intercardinal labels NE, SE, SW, NW: 10 px, weight 600.
- Label letter spacing: 0.14 em.
- Heading readout: 11 px, weight 600, letter spacing 0.34 em, tabular
  numbers, with matching text indent so the wide spacing stays centred.
- Distance pill: 10 px, weight 600, letter spacing 0.2 em, tabular numbers.
- North keeps spice colour at all times. Shape and position also mark North,
  so colour is a second cue.

Labels near centre swell up to scale 1.22 and brighten. The swell arc is
0.3 rad from centre. Edge labels fade across the last 0.26 rad of the strip
and hide past the visible arc.

## 6. Angle maths, locked

One convention serves camera, controller, objectives, and compass:

```text
forward on XZ = (sin a, cos a)
a = 0        forward +Z   label N
a = +PI / 2  forward +X   label E
a = PI       forward -Z   label S
a = -PI / 2  forward -X   label W
```

Bearings grow clockwise seen from above. Target bearing from rider offset:

```js
const targetBearing = Math.atan2(dx, dz);
const targetDistance = Math.hypot(dx, dz);
```

Strip mapping:

- Visible arc: 90 degrees each side of centre, 180 degrees total.
- `pxPerRad = (width / 2) / (PI / 2)`.
- Tick x: `half + wrapPi(tickBearing - facing) * pxPerRad`.
- Marker relative bearing: `wrapPi(targetBearing - facing)`.
- Positive relative bearing puts the marker right of centre. The rider turns
  right to centre it.
- Wrap across North must land near centre. Facing just west of North with a
  target just east of North reads as a small right offset.
- Facing and bearing may grow past one turn during a long session. Every
  consumer wraps with `wrapPi` before use.
- A non-finite facing skips the frame. The strip holds its last good pose.

Half circle arc is the right call for this game. A full circle strip would
halve the pixels per degree and blur small steering corrections. A narrower
arc would pin the marker during normal carving turns. Keep 180 degrees.

## 7. Marker states

| State | Trigger | Look | Rider reads |
|---|---|---|---|
| Ahead | Relative bearing inside 90 degrees | Solid diamond, full opacity, halo on | Turn toward the diamond until it sits under the caret |
| Aligned | Within 0.14 rad of centre | Halo flares, marker scale peaks, core brightens toward pale gold | Hold this line |
| Near | Distance falls toward 0 from 320 m | Marker grows, halo grows, pulse quickens in bucketed steps | Bloom is close, watch the ground |
| Behind | Relative bearing past 90 degrees | Marker pins to nearest edge, hollow fill, opacity 0.75, halo dim, side arrow shows | Turn toward the pinned edge |
| No target | Bearing null or NaN | Marker and distance pill hidden, ticks keep sliding | Heading only |
| No distance | Distance null, invalid, or negative | Marker shows, pill hidden, proximity uses a fixed mid value | Direction only |

Marker scale formula, current code:

```text
proximity = clamp(1 - distance / 320, 0, 1), or 0.35 with no distance
alignment = clamp(1 - absRel / 0.14, 0, 1), forced to 0 when behind
scale     = 0.9 + proximity * 0.45 + alignment * 0.25
```

Distance text: whole metres under 1000 m, one decimal kilometre value at
1000 m and past it. Examples: `128 m`, `2.4 km`. Rewrite the text node only
when the string changes.

One marker only. The objectives system already picks the nearest bloom.
Extra diamonds for farther blooms would split attention during a fast carve
and need a new API. Skip them for this pass.

## 8. Motion rules

- Ticks and marker move by `translate3d` transforms from preallocated DOM
  nodes. No layout reads in steady state. Width caches on construct and on
  window resize.
- No smoothing on facing or marker bearing. Steering feedback must feel
  direct. Any lag here reads as input lag in the worm.
- Halo pulse is a CSS animation on an inner disc. Pulse speed changes in
  bucketed steps with proximity, so style writes stay rare.
- Glow colour changes in quantised buckets. Paint churn stays low.
- Heading text rewrites only when the degree value changes.
- `setVisible(false)` fades the whole strip for menus and title states.
  Riding always shows it.

Proposed motion guard for the owner: honour `prefers-reduced-motion` by
stopping the halo pulse and label swell while keeping tick slide, marker
position, and distance updates. Position data is gameplay. Pulse is decor.

## 9. Proposed refinements, ranked

Each item is a request to Employee 24 through the CEO. None blocks play.

1. Distance pill clamp. The pill tracks marker x, and marker x clamps to
   16 px from each end. On a narrow screen the pill can spill past the strip
   edge and past the viewport edge. Clamp pill centre to half pill width
   plus 4 px inside the strip width. Cache pill width on text change.
2. Reduced motion guard, as in section 8.
3. Target switch cue. When the nearest bloom changes after a collect, the
   diamond jumps to a new bearing in one frame. A 120 ms opacity dip on the
   marker would mark the switch as a new target. This needs an optional
   target id argument from objectives, so it waits for CEO wiring approval.
   Default stays instant and honest.
4. Collect flash. A short halo flare on collect would tie compass, chime,
   and HUD pulse together. Same wiring question as item 3. Keep it optional
   and cheap, transform and opacity only.
5. Narrow screen check. Shoot ride POV at 390 px and 768 px widths with
   touch buttons visible. If the strip crowds side HUD text, drop width to
   68vw under 560 px and shrink cardinal labels to 13 px. Decide from the
   screenshot, from code reading alone no change.

Items 3 and 4 must never delay the marker reaching its true bearing. The
diamond position stays correct on the first frame after a switch. Only
opacity and halo may animate.

## 10. Accessibility and readability

- Colour never carries meaning alone. Behind state adds hollow fill, edge
  pin, and arrow. North adds position and heading readout. Aligned state
  adds centre position under the caret.
- Diamond shape separates the spice marker from round HUD pips and from
  letter labels at a glance.
- Tabular numbers stop heading and distance text jitter while values change.
- Minimum label size is 10 px for intercardinals. Cardinals and the marker
  carry the fast read. Intercardinals serve slow orientation checks.
- The strip is decorative for assistive tech, hence `aria-hidden: true`.
  Game state for screen readers belongs in HUD live text if that work starts.

## 11. Acceptance tests

Code checks for the owner:

- `node --check src/game/compass.js` passes.
- Fake DOM assertions cover: N centred facing 0, E at right edge facing 0,
  S hidden facing 0, ahead target centred, behind-left pin with hollow fill,
  behind-right pin, North wrap near centre, kilometre formatting, null
  bearing hides marker, null distance hides pill, close target scales up.

Screenshot gate, real player POV per standing order:

1. Ride shot facing a bloom at mid distance. Marker off centre, pill
   readable, labels clear against sky.
2. Ride shot aligned with bloom. Diamond under caret, halo flare visible.
3. Ride shot with bloom behind. Hollow diamond pinned at one edge, arrow
   pointing the turn way, pill inside the viewport.
4. Crest shot with pale sand behind the strip. Labels still readable.
5. Narrow widths, 390 px and 768 px, touch buttons on. No overlap with HUD
   or touch controls.
6. Title and boot shots. Compass hidden or faded per menu state, no strip
   over title type.

A gate passes when the screenshot looks right. VM limits on WebGPU mean ride
POV shots may need Anthony desktop Chrome. Say so plainly in the owner
report if that happens. Code inspection alone never passes this gate.

## 12. Risks and open calls

- Bright sky at midday grade may wash out sand labels. Ink shadow and ink
  wash carry the fix. Judge from gate shot 4 before raising label weight.
- Heading degrees may invite number watching. The point name leads and the
  degrees sit small. Keep both for one playtest round, then cut degrees if
  Anthony reports clutter.
- Marker beam height is 38 px inside a 48 px band. Taller beams would cross
  the label row and fight the caret. Keep the beam inside the band.
- Any palette shift in the Step 2 sand conversion must recheck spice orange
  against new sand and sky values. Compass spice must match bloom emissive
  colour in the world, so the eye links diamond to bloom.

## 13. Summary for CEO

Keep the shipped strip. It matches company palette, type, and angle
convention, costs no layout work per frame, and reads in one glance.
Approve refinement 1 and 2 for Employee 24 when a slot opens. Hold 3 and 4
until objectives can pass a target id. Decide 5 from narrow POV shots.
