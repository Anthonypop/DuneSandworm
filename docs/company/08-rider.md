# Employee 8: Rider Character

## What changed

The procedural figure now reads as a desert stillsuit rider standing on a
worm, holding a maker hook in each fist.

### src/character/build.js

- Material slots renamed for the rider: 0 stillsuit body, 1 cloak umber,
  2 sand cloth, 3 leather, 4 skin, 5 spice orange trim, 6 sandy hood trim,
  7 maker hook bone (new export M_HOOK, slot 7 was spare).
- Torso now uses the dark suit slot. Chest and shoulders are a little
  broader, upper arms and thighs a little stronger. Bind joints unchanged,
  so cloth pins and skeleton stay aligned.
- Maker hooks: pale bone shaft gripped in each fist, curving forward into a
  hook tip, with a spice orange grip wrap. Bound to the hand bones.
- Spice orange accents where the garments leave the body visible: face
  wrap, waist sash, chest harness band, forearm cuffs, shin wraps, boot
  bands, goggle strap line.
- Stillsuit detail: goggle strap across the eyes, two nose tubes running
  from chest to face wrap, leather bracers, thigh straps.
- Hood pulled tighter: rim, base, and crown radius all reduced, so it
  reads as a close stillsuit hood.
- Shell trim toned down: hood shells 22 to 14 with strand length 0.048 to
  0.022, cuff shells 18 to 10 with length 0.032 to 0.014. It now reads as
  short sandy hood edging.

### src/character/figure.js

- Riding stance at full surf: feet wide across the ridge (lateral 0.21)
  and staggered along it (0.16), toes angled out 0.38 rad gripping either
  side, knees deeper (crouch 0.16 plus speed term), torso prouder (pitch
  term 0.20 plus speed term), small balance sway and bounce.
- Hands hang low and forward beside the worm flanks so the maker hooks
  point down at the segments. Through a carve the trailing hand lifts and
  the leading hand presses in.
- Boot sink on the worm is near zero (0.008) for a firm footing.
- New root lift hook: `figure.rootOffsetY`, metres above the controller
  ground point, default 0. See CEO section below.
- Public API otherwise unchanged: Figure class, update(dt, ch),
  handPosition, joint, skin, footPos, touchdown, bone index exports.

### src/shaders/char.fragment.wgsl

- New `stillsuitAlbedo(slot)` palette keyed by material slot. The shader
  uses it in place of the matAlbedo rgb, because character.js still uploads
  the old snow colours and nobody owns that file in this wave. Roughness
  still comes from the uniform.
- Palette, linear: suit (0.022, 0.018, 0.016), cloak (0.045, 0.032, 0.022),
  sand cloth (0.160, 0.115, 0.070), leather (0.035, 0.022, 0.014), skin
  (0.110, 0.065, 0.045), spice orange (0.460, 0.135, 0.020), hood trim
  (0.280, 0.200, 0.120), hook bone (0.300, 0.250, 0.180).
- Sand dusting: up-facing cloth collects a pale film broken by slub noise,
  so hood crown and shoulders read dusty while vertical surfaces stay dark.
  Spice trim keeps most of its colour.
- Ground bounce warmed and strengthened for bright sand.

## How the CEO lifts the figure onto the worm back

Set one field per frame, in main.js or wherever the worm updates:

```js
character.figure.rootOffsetY = wormBackY - terrain.heightAt(x, z);
```

where wormBackY is the world height of the worm back surface under the
rider and x, z is the controller position. The lift applies to the pelvis,
both planted feet, swing targets, and the riding stance together, so the
stance never stretches and the feet stay glued to the back as the worm
undulates. A constant value also works if the controller already rides at
a fixed height over the sand. Leave it at 0 and ground behaviour is
unchanged.

Two related notes:

- The cloth solver in src/character/cloth.js collides garments with the
  terrain, so the scarf and cloak may clip through the worm body until
  Employee 9 or the CEO gives the solver the same lift.
- Snow contact brushes read foot positions, which now include the lift.
  Employee 3 may want the trench stamp to follow the worm instead of the
  boots.

## Checks run

- `node --check` passes on build.js and figure.js.
- Headless geometry build with stubbed Babylon classes: body 4518
  triangles, 2727 vertices, zero NaN positions, every vertex bone weights
  sum to 1, material slots used 0, 3, 4, 5, 7. Fur 4832 triangles, zero
  NaN. Height range -0.008 to 1.782 m.
- Figure smoke test, 240 frames at full surf with rootOffsetY 2.5 over
  terrain height 10: skin matrices all finite, both feet settle at
  y 12.492 (terrain 10 + lift 2.5 - sink 0.008), foot spread 0.528 m.
- Added lines checked: no em dashes, no banned phrasing. Older comments in
  these files still contain em dashes from the original engine.

## Risks and requests for CEO

1. character.js palette sync. The shader override makes the rider correct
   today. For a clean codebase, update the PALETTE table in
   src/character/character.js to the values listed above and change
   `_furCol` from (0.74, 0.755, 0.795) to sandy (0.45, 0.34, 0.20). After
   that, the stillsuitAlbedo override can be removed in a later pass.
   Until then, keep the two palettes in sync by hand.
2. The mantle and sleeve cloth panels still cover the chest harness and
   forearm bracers. Both accents appear once Employee 9 turns the panels
   into scarf and cloak. Face wrap, hooks, shin wraps, and boot bands read
   already.
3. Spice orange at (0.460, 0.135, 0.020) is a first guess under AgX and a
   warm desert sun. It may want a small push after the first screenshot.
4. Hook length reaches about 0.45 m below the fist. If the worm back is
   narrow, the tips may float wide of the flanks; stance hand width is the
   knob (0.30 lateral in _poseArms).
