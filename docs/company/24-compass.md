# 24. Minimap and Compass

Employee 24. Mission: compass strip at top centre showing heading ticks and
a spice orange marker for the nearest spice objective.

## Files touched

- Created `src/game/compass.js` (only code file).
- Created this report, `docs/company/24-compass.md`.
- No other files edited. CEO wires the module into `src/main.js`.

## What was built

- Fixed strip at top centre, width `min(440px, 72vw)`, safe-area aware,
  `pointer-events: none`, z-index 40 (below the boot screen at 100).
- Desert styling: sand serif type (Georgia), wide letter spacing, thin
  1px rules top and bottom, soft ink wash fading at both ends, edge fade
  mask. North label and the spice marker use spice orange `#ff7d1f`.
- Heading labels N, NE, E, SE, S, SW, W, NW plus minor ticks every 15
  degrees, taller on the 45 degree points. Ticks slide past a fixed centre
  caret and hairline, fade near the strip edges, and hide beyond the
  visible arc. The strip shows 90 degrees either side of centre.
- Spice objective marker: glowing orange diamond on the tick row with a
  distance label below the strip tracking it (`128 m`, `2.4 km` past
  1000 m). The diamond grows as the rider closes in (scale 0.85 far to
  1.35 at point blank).
- Behind behaviour: when the target sits more than 90 degrees off the
  nose, the marker clamps to the nearest strip edge, turns hollow, and
  dims to 0.7 opacity, with the distance label still showing. The rider
  reads the turn direction from which edge it pins to.
- Per-frame cost: preallocated tick and label elements moved with
  `translate3d` transforms. Width is cached and refreshed on window
  resize, so update reads no layout in the steady state.

## API

```js
import { Compass } from './game/compass.js';

const compass = new Compass();          // optional parent element arg,
                                        // defaults to document.body
compass.update(facing, targetBearing, targetDistance);
compass.setVisible(false);              // fade out for menus, true to show
compass.destroy();                      // optional cleanup, removes DOM
```

- `update(facing, targetBearing, targetDistance)`
  - `facing`: rider yaw in radians, straight from `controller.facing`.
  - `targetBearing`: world yaw of the nearest spice objective, same
    convention as facing. Pass `null` or `NaN` for no objective and the
    marker plus distance label hide.
  - `targetDistance`: metres to the objective. Pass `null` to show the
    marker with no distance label.
- `setVisible(v)`: fades the whole strip in or out over 300 ms.
- Safe in odd states: a non-finite `facing` skips the frame, and the
  constructor paints a first frame facing North with no objective.

## Angle convention (read before wiring)

World yaw in radians, clockwise seen from above, matching the controller
forward vector `(sin(facing), cos(facing))` in XZ:

| Yaw | Direction | Label |
| --- | --- | --- |
| 0 | +Z | N |
| +PI / 2 | +X | E |
| PI | -Z | S |
| -PI / 2 | -X | W |

Bearing of a target at offset `(dx, dz)` from the rider:

```js
const dx = target.x - rider.x;
const dz = target.z - rider.z;
const targetBearing = Math.atan2(dx, dz);
const targetDistance = Math.hypot(dx, dz);
compass.update(controller.facing, targetBearing, targetDistance);
```

A target to the rider's right gives a positive relative bearing and the
marker sits right of centre. Relative bearings wrap across North, so a
target just east of North while facing just west of North reads near
centre.

## Checks run

- `node --check src/game/compass.js`: pass.
- Fake DOM test in Node (stub document and window, 440 px strip), 20
  assertions, all pass:
  - N centred and E at the right edge while facing 0, S hidden.
  - East target pins at the right edge, solid fill, `128 m` label.
  - Target straight ahead centres, bearing from `Math.atan2(dx, dz)`.
  - Behind target clamps to an edge, hollow fill, 0.7 opacity.
  - Behind-left clamps left, behind-right clamps right.
  - Wrap across North lands near centre; close target scales the marker.
  - `2.4 km` formatting; null distance hides the label only; null target
    hides marker and label.
  - `setVisible` both ways, `pointer-events: none` present, `destroy`
    detaches the root.
- Grep for em dashes and banned phrasing in the new file: clean.

## Risks and requests for CEO

- Wiring request: construct once after boot, call `update` every frame
  with the nearest uncollected spice objective from Employee 21's
  objectives module, and call `setVisible(false)` while the title or boot
  screen is up if the strip should stay hidden there.
- North is +Z by design, since facing 0 already points along +Z. If the
  CEO prefers North along -Z, say the word and the label bearings rotate
  by PI in one place (`LABELS` plus the marker relative bearing).
- Visual check still owed in a real browser: label legibility over bright
  sand at noon lighting, and strip overlap with Employee 18's HUD. The
  ink wash and text shadows are the current guard.
