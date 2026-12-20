# r9-051 scarf: rigid strip at rest, oversized sheet in clipping frames

## Verdict

The scarf solver runs. The authored panel gives it almost nothing to solve.
Its rest shape is a straight, flat, doubled sheet hanging clear of the back,
the shape-memory anchors pull every row back to that sheet, the bending
constraints defend the straight spine, and rest wind is too weak against
gravity plus the shared damping to break the pose. Fix the panel geometry,
scale, RATE table, and two per-panel solver constants in `cloth.js`. Leave
the shared robe, mantle, and sleeve tuning untouched. This rides in the same
single commit as the right-click worm gate.

## Evidence

- Scale and placement: `src/character/cloth.js:323-340`. The panel is
  12 cols by 14 rows, render 24 by 42. ROWS run from y 1.520 down to
  y 0.580 on a 1.79 m figure (`src/character/figure.js:48`), so the tail is
  0.94 m long. Half-width peaks at 0.102 m, giving a 0.204 m wide,
  roughly 0.19 square metre broad face. Rows 4 to 13 sit at z -0.280 to
  -0.300, well behind the torso.
- Ring orientation: `src/character/cloth.js:345-353`. Each ring writes
  `x = cx + sin(a) * hw`, `y = cy + cos(a) * ht`, `z = cz`. Half-thickness
  `ht` goes into y, so the two broad faces share one z plane and sit
  0.020 to 0.050 m apart vertically. Every other panel puts ring depth in z
  (robe `cloth.js:183-185`, mantle `cloth.js:242-244`, sleeves `cloth.js:312-314`).
  The scarf reads as one flat sheet facing the rear camera, with a doubled
  edge, and it has no real thickness when the camera orbits or clips past.
- Shape memory defends the sheet: `src/character/cloth.js:331` sets
  RATE `[Infinity, 40, 14, 6, 2.4, 1.3, 0.85, 0.6, 0.45, 0.36, 0.3, 0.26,
  0.22, 0.18]`. Rows 2 to 5 still follow the chest target at 14 down to
  1.3 per second. `_anchors` at `cloth.js:488-509` pulls every particle
  toward the skinned bind pose, and the bind pose is the straight sheet.
  The header at `cloth.js:15-19` calls 0.2 to 0.5 shape memory only, and
  the tail sits in that band, so the tail remembers straight.
- Bending stiffness: `src/character/cloth.js:517-538`. Distance links solve
  at stiffness 1 for 6 iterations (`cloth.js:368`), and the two-row bending
  links solve at `bendK 0.22` on the last 3 iterations for every panel.
  Rest lengths come from the bind pose (`cloth.js:82-102`), so bending
  actively restores the straight spine. The robe wants that. A 14-row
  scarf tail turns into a board.
- Rest wind cannot break it: `src/core/settings.js:37-38` sets wind
  direction 42 degrees, strength 1.0. `cloth.js:412-418` makes apparent
  wind 3.2 m/s at rest. Drag at `cloth.js:449-467` gives about
  0.87 m/s2 horizontal acceleration against gravity 9.81 m/s2, a hang
  tilt near 5 degrees, before anchors and bending pull it back.
  Turbulence is scaled by `drag * 0.25`, about 0.07 m/s2 at rest.
  Damping at `cloth.js:452` is `pow(0.90, h * 60)`, shedding 10 percent
  of velocity per frame at 60 fps, shared across all garments.
- No body contact shapes it: `cloth.js:329` collides with `C_TORSO` only,
  and the torso capsule radius is 0.175 m (`cloth.js:372`). The tail at
  z -0.28 to -0.30 clears the capsule by about 0.11 m, so collision
  never drapes it against the back or mantle. It hangs in free air as a
  detached strip, attached only at the welded neck row and the stiff
  rows under it.
- Clipping frames: `src/core/camera.js:41` sets near plane 0.12 m,
  `camera.js:31` sets minimum distance 2.6 m, `camera.js:54-55` spawn
  distance 6.2 m. At legal distances the scarf is small, about 4.5
  degrees wide at 2.6 m. It fills the screen only when the spring pivot
  (`camera.js:134-140`) lags and the eye passes within roughly 0.5 m of
  the tail, where the 0.94 m sheet spans more than the 58 degree
  vertical FOV (`camera.js:43`). Shrinking the sheet cuts that fill
  directly. A camera collision fix belongs to the camera topic.

## Exact proposed change, all in src/character/cloth.js

1. Panel spec at `cloth.js:324-330`: keep cols 12, rows 14, renderCols 24,
   renderRows 42, collide `C_TORSO`. Set `weaveU: 0.36, weaveV: 0.82`.
   Add two spec fields, `bendK: 0.06, dampBase: 0.965`, stored in the
   `ClothPanel` constructor beside `groundRows` (`cloth.js:60-63`) with
   defaults `spec.bendK ?? 0.22` and `spec.dampBase ?? 0.90` so other
   panels keep current behaviour byte for byte.
2. RATE at `cloth.js:331` becomes
   `[Infinity, 24, 7, 2.5, 1.0, 0.55, 0.38, 0.30, 0.24, 0.20, 0.16, 0.13, 0.11, 0.09]`.
   Row 0 stays welded to the neck. Row 1 at 24 per second keeps the wrap
   seated. Rows 2 to 5 drop into the loose cloth band. The tail keeps a
   small shape-memory floor, 0.09 to 0.16, under the header band, because
   the closed ring links already preserve tail width.
3. ROWS at `cloth.js:332-340` becomes the table below. Length scales by
   0.78 (tail ends at y 0.787, length 0.73 m), depth pulls toward the
   back (deepest z -0.244, capsule clearance about 0.07 m), half-width
   scales by 0.75 (peak width 0.152 m), half-thickness scales by 0.8.

   ```js
   const ROWS = [
       [1.520, -0.100, 0.064, 0.018], [1.501, -0.161, 0.074, 0.019],
       [1.458, -0.197, 0.076, 0.020], [1.403, -0.219, 0.076, 0.020],
       [1.341, -0.232, 0.075, 0.019], [1.274, -0.238, 0.074, 0.019],
       [1.208, -0.241, 0.071, 0.018], [1.142, -0.243, 0.069, 0.018],
       [1.075, -0.244, 0.066, 0.017], [1.013, -0.243, 0.062, 0.016],
       [0.951, -0.240, 0.058, 0.014], [0.892, -0.237, 0.052, 0.013],
       [0.838, -0.233, 0.044, 0.011], [0.787, -0.230, 0.030, 0.008],
   ];
   ```

4. Ring write at `cloth.js:344-350`: give the tail a rest S-curve and
   real thickness in z, plus a small fold ripple that grows toward the
   tip so the broad face catches broken light.

   ```js
   const cx = 0.045 * Math.sin(v * 5.2);
   // per column:
   p.bindPos[o] = cx + Math.sin(a) * hw;
   p.bindPos[o + 1] = cy;
   p.bindPos[o + 2] = cz + Math.cos(a) * ht
       + 0.012 * v * Math.sin(a * 3 + v * 9.0);
   ```

   Rest lengths and shape-memory targets inherit the curve from
   `finalise()` (`cloth.js:83-102`) with zero extra code.
5. Solver reads the per-panel constants: `cloth.js:452` becomes
   `const damp = Math.pow(p.dampBase, h * 60);` and `cloth.js:521`
   becomes `const bendK = iteration >= ITERATIONS - 3 ? p.bendK : 0;`.
   Scarf damping 0.965 sheds 3.5 percent per frame at 60 fps, so gust
   flutter survives. Scarf bendK 0.06 lets the tail curve under its own
   weight and wind. Global drag, gravity, and iteration count stay put,
   so surf behaviour at 19 m/s keeps its current whip.

Expected rest read: a 0.73 m by 0.15 m tail with visible thickness,
an S-curve silhouette, tip sway from the existing gusts
(`cloth.js:415`), and screen fill in a 0.5 m clipping frame cut by
about 40 percent from area alone.

## Top risk

Tail collapse and back clipping during surf. RATE floor 0.09 with
bendK 0.06 may let the tail rope up, wrap the torso capsule, or flap
through the mantle when apparent wind hits surf speed and drag
acceleration passes 30 m/s2. The ring links and the `C_TORSO` capsule
push-out (`cloth.js:542-571`) are the guards. If the tail misbehaves,
raise rows 8 to 13 RATE to a 0.14 floor first, then bendK to 0.10.
Keep the new geometry either way, since geometry carries the rest fix.

## Test

Player POV screenshots, same session, before and after values applied:

1. Spawn, idle 10 s, camera behind at 6.2 m and at minimum 2.6 m.
   Pass: tail shows S-curve and thickness, tip moves with gusts,
   silhouette differs frame to frame.
2. Orbit 360 degrees at 2.6 m. Pass: edge-on views show a thin tail
   with two faces in z, zero doubled-sheet offset in y.
3. Walk, sprint, then hold right-click surf for 10 s with two hard
   carves. Pass: tail streams behind, stays clear of the mantle and
   torso, settles back to the S-curve within about 3 s of stopping.
4. Zoom to minimum and push the camera through the character on a
   slope. Pass: clipping frames show a narrow strip, screen fill
   clearly under the old sheet, near plane pops stay brief.
5. Regression glance at robe hem, mantle, and sleeves at rest and
   surf. Pass: unchanged, since their spec defaults preserve 0.22
   bendK and 0.90 dampBase.
