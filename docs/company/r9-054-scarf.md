# r9-054 scarf: rigid strip at rest, oversized sheet in clipping frames

## Verdict

The scarf scale is sane. The rigid read comes from solver tuning shared with the robe: a closed tube ring, full stiffness distance links, strong velocity damping, weak resting wind, plus shape memory pulling every row toward a straight chest bone target. The oversized sheet in clipping frames comes from camera proximity. The strip hangs 0.28 to 0.30 m behind the torso, directly in the orbit path, and the camera near plane is 0.12 m, so a close camera sits inside the strip and fills the frame with it. Fix tuning per panel, shrink the strip modestly, and fade the scarf at close camera range. Keep the worm visibility change separate and first in the single commit plan.

## Evidence

- Panel spec, `src/character/cloth.js:323-330`: cols 12, rows 14, renderCols 24, renderRows 42, weaveU 0.46, weaveV 1.05, collide C_TORSO only, groundRows 0.
- Shape, `src/character/cloth.js:332-352`: ROWS gives cy 1.520 down to 0.580 (0.94 m long), cz -0.100 down to -0.300, half width hw 0.085 to 0.102 tapering to 0.040 (full width about 0.20 m), half thickness ht 0.010 to 0.025. Bind x uses sin(a)*hw, bind y uses cos(a)*ht, bind z is constant per row. The ring is a flattened closed tube lying in the XY plane, extruded down the back. Width and length suit a 1.7 m figure. Perceived oversize arrives with camera proximity.
- RATE, `src/character/cloth.js:331`: [Infinity, 40, 14, 6, 2.4, 1.3, 0.85, 0.6, 0.45, 0.36, 0.3, 0.26, 0.22, 0.18]. Rows 2 to 5 sit at 14, 6, 2.4, 1.3 per second. Header guidance at `cloth.js:14-19` calls 10 to 60 close following and 1 to 5 loose cloth. Half the strip lives in close following territory, so the upper strip tracks the chest as a rigid board and the tail inherits that line.
- Shape memory, `cloth.js:488-510`: _anchors pulls every particle toward its skinned bind target at its RATE, divided across ITERATIONS. Tail rates 0.18 to 0.45 give time constants of 2.2 to 5.6 s toward a straight vertical target on B_CHEST (`cloth.js:351`). Any sway decays back to the authored straight strip.
- Constraint stiffness, `cloth.js:368` ITERATIONS 6, `cloth.js:518-537` _distance: ring links and down links solve at stiffness 1, bending links at bendK 0.22 on the last three iterations. Six Gauss-Seidel passes at full stiffness on a closed ring make an inextensible band. The robe wants that. A scarf wants shear and curl, and this panel shares robe values with zero per panel override.
- Damping and wind, `cloth.js:445-467`: damp = 0.90^(h*60) removes about 10 percent of velocity per 60 Hz frame. Resting wind speed is 3.2 * windStrength 1.0 with gust factor, from `cloth.js:414-418` and `src/core/settings.js:37-38`. drag = 0.085 * wmag gives about 0.27 at rest, wind acceleration about 0.9 m/s2 against gravity 9.81. Turbulence adds drag * 0.25. Result at spawn: gravity wins, damping kills residual motion, strip hangs straight and still.
- Collision, `cloth.js:371-381` and `cloth.js:542-574`: torso capsule radius 0.175. Strip cz -0.28 to -0.30 clears the capsule by about 0.11 m, so contact never breaks the straight hang, and the strip floats behind the back in free space where the camera orbit travels.
- Camera, `src/core/camera.js:41-42`: minZ 0.12, maxZ 4200. Default distance 6.2 at `camera.js:54`. During surf and spawn framing the camera closes in, crosses the strip plane at cz about -0.29, and the 0.20 m wide strip at under 0.12 m from the lens covers the screen. Catmull-Rom reconstruction in `src/shaders/lib/charSkin.wgsl:61-140` smooths the 12 by 14 grid to 24 by 42 render vertices and adds slight overshoot at the flattened ring edges, widening the sheet read at close range.

## Exact proposed change

All values land in `src/character/cloth.js` unless named. One commit, alongside the worm visibility gate.

1. RATE at line 331, loosen the upper half and halve tail shape memory:
   `const RATE = [Infinity, 24, 7, 2.6, 1.1, 0.6, 0.4, 0.3, 0.24, 0.2, 0.16, 0.13, 0.11, 0.09];`
   Row 2 drops from weld adjacent 14 to cloth range 7. Tail time constants stretch to 4 to 11 s, so sway survives and gravity plus wind own the shape.
2. Scale at lines 332-340: multiply every hw by 0.82 (peak 0.102 to 0.084, full width about 0.17 m), raise the last four cy values to shorten the tail by about 0.14 m: 0.790, 0.740, 0.695, 0.660 replacing 0.790, 0.715, 0.645, 0.580. Pull cz inward by 0.04 on rows 4 to 13 (peak -0.300 to -0.260) so the strip hugs the back and exits the common camera path sooner. Set weaveU 0.38, weaveV 0.88 to keep weave density physical after the shrink.
3. Per panel solver knobs. Add `bendK` and `windMul` to the ClothPanel spec copy in the constructor near line 53, defaulting bendK 0.22 and windMul 1. Scarf spec gains `bendK: 0.06, windMul: 2.4`. In _distance line 521 use `p.bendK` in place of the literal 0.22. In _step, scale ax and az wind terms by `p.windMul` at lines 465-467. Resting wind acceleration on the scarf rises to about 2.1 m/s2, enough for visible sway at spawn, still well under gravity.
4. Damping per panel. Add `dampKeep` spec field, default 0.90, scarf 0.96. Line 452 becomes `Math.pow(p.dampKeep, h * 60)`. Tail motion persists about 2.5 times longer per swing.
5. Close camera fade. `src/shaders/cloth.vertex.wgsl` already receives cameraPos and emits vViewDist. Pass panel index through vAux or a new varying, then in the shared fragment shader fade alpha for the scarf material M_TRIM when vViewDist runs 0.55 down to 0.25 m. Camera inside 0.25 m sees through the strip. Robe and mantle keep full opacity at every range.
6. Leave cols, rows, renderCols, renderRows, collide mask, and groundRows unchanged. Grid density already suits the strip, and torso only collision keeps cost flat.

## Top risk

Loosening RATE plus bendK plus damping together can flip the strip from rigid to whippy, with tail lag swinging through the torso capsule during fast turns and surf starts. The capsule pushout at `cloth.js:558-572` resolves penetration per particle after constraints, so a fast swing can pop particles to the capsule surface in one frame. Mitigation inside the same commit: keep row 1 at 24 and row 2 at 7 as the hinge, and check the turn test below before touching values again. Tune one knob per playtest after this landing.

## Test

1. Spawn, hold still 10 s, screenshot at 2 s and 10 s. Pass: tail shows slow sway of at least 3 cm lateral travel, strip curve visible along its length, straight board read gone.
2. Walk forward 5 s, stop, screenshot 1 s after stop. Pass: tail overshoots once, settles within 3 s, zero torso clipping.
3. Hold right click surf 10 s with two hard turns, screenshot mid turn. Pass: strip streams behind, tail lag reads as cloth, zero capsule pop, zero screen filling sheet during camera swing.
4. Zoom camera to minimum distance and orbit 360 degrees around the character. Pass: scarf fades before filling the frame, robe and mantle stay solid, fade band shows no hard edge pop.
5. Frame rate check on the usual scene. Pass: solver cost unchanged within noise, since panel counts and iterations stay fixed.
