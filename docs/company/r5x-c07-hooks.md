# C7 Maker Hooks: Visual Plan

Scope: geometry and palette only. One matched pair, built once and mirrored.

## Read

Two long curved hooks, one in each hand, tips angled down and forward into the worm segment beside the rider feet. The silhouette does the work: pale bone curve against dark stillsuit and darker worm hide, with a spice orange grip wrap tying the pair to the scarf and trim. At chase distance the hooks should read as two bright arcs framing the stance.

## Geometry

- Build each hook as a lofted tube along a quadratic curve, reusing the rider builder pattern: 14 segments around, UVs in metres, smooth normals from one pass, two bone influences per vertex.
- Length about 0.62 m from grip end to tip. Shaft radius 0.020 m at the grip, tapering to 0.006 m at the tip.
- Curve: grip section runs fairly straight for the first 0.22 m, then bends forward and down through roughly 70 degrees so the tip points into the hide. Tip finishes in a short flattened claw, slightly wider than the shaft, with a chisel edge.
- Grip: three raised wrap rings over the hand section, each a short torus-like loft bulge, radius 0.026 m. Rings give the hand a visual seat and catch rim light.
- Eyelet: one small closed ring at the butt end, radius 0.030 m, tube radius 0.007 m. A short tether cord runs from eyelet to the wrist, built as a thin lofted tube at radius 0.006 m with a gentle sag curve.
- Skinning: grip end fully weighted to the hand bone, tip weighted toward the hand bone with a small forearm share so the hook lags a touch through carves. Tether weights blend wrist to grip.
- Pose anchors: grips sit at the hand targets, tips planted about 0.35 m ahead of each boot and 0.45 m outboard, sunk just into the segment surface. A faint dark puncture decal or a small displaced ring of hide at each tip sells the plant. Keep that detail cheap: one flattened dark disc per tip, radius 0.05 m.
- Triangle budget: roughly 900 triangles per hook including tether. Both hooks join the existing body mesh and material, so no new draw call, pipeline, or registration step.

## Palette

Use existing slots only. No new uniform entries.

| Part | Slot | Value (linear rgb, rough) | Why |
| --- | --- | --- | --- |
| Shaft and claw | 7 hook bone | (0.320, 0.270, 0.200, 0.55) | Pale warm bone. Brightest hard surface on the rider, clear of sand value because it sits over dark hide |
| Grip rings | 3 leather | (0.048, 0.033, 0.024, 0.60) | Matches belt, hands, boots. Grounds the hand on the shaft |
| Wrap band | 5 spice orange | (0.420, 0.130, 0.025, 0.72) | One thin band above the grip. Same accent as scarf and trim |
| Tether cord | 3 leather | as above | Quiet line from wrist to eyelet |
| Puncture disc | 0 stillsuit dark | (0.028, 0.024, 0.020, 0.82) | Reads as shadowed wound shadow at the tip |

Slot 7 currently stamps no geometry, so claiming it for hook bone costs one palette row edit in `character.js` and nothing else. Baked AO: 0.85 on the shaft, 0.55 inside the grip rings, 0.40 on the puncture disc. Roughness 0.55 on bone gives a soft sun glint along the curve, which helps the arc read while moving.

## Checks

- Screenshot from chase POV: both arcs visible, tips clear of the boots, spice bands level with each other.
- Screenshot from the side at rest: curve angle reads as a hook, claw tip touches hide, tether sag clears the thigh.
- Carve left and right: hooks stay planted with the stance, no grip sliding through the hand, no tether clipping the cloak.
- Backlit shot: bone rim holds against bright sand, grip rings stay dark, puncture discs stay subtle.
