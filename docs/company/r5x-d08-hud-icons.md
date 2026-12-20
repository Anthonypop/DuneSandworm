# Dept D8, HUD Icons, Text and CSS Only Plan

Scope: plan only. No code changed. Source read: `src/game/hud.js`,
`src/game/compass.js`, `docs/company/18-hud.md`, `r5-18-hud.md`.

## 1. Verdict

Add small CSS-drawn icons beside the existing text labels. Keep every
word label. Icons speed up scanning at ride speed, words carry the
meaning for a first-time player. Zero image files, zero icon font,
zero external assets. That keeps the HUD rule from `18-hud.md` intact
and keeps the icon set inside the one injected stylesheet in hud.js.

Current HUD inventory, all text today:

| Slot | Place | Text today |
|---|---|---|
| Spice count | top left | label Spice, value `3 / 12`, rising `+1` |
| Timer | top centre | label Time, value `m:ss`, four urgency tiers |
| Speed | top right | label Speed, value plus `km/h`, mute line below |
| Mute | under speed | `M` plus Sound on or Sound off |
| Abilities | bottom left | keys 1 to 5, five names, active row, flash row |
| Message | upper middle | announcement text between two rules |
| Compass | top centre strip | cardinal letters, diamond spice marker, distance pill |

## 2. Design rules

1. **One grid.** Every icon lives in a 16px square box, 14px under the
   720px breakpoint. Stroke weight 1.5px. Shapes sit on whole pixels
   where possible so lines stay crisp over the blurred panel.
2. **One colour source.** Icons use `currentColor`. The label colour
   already shifts with state, so the icon inherits warn, low, critical,
   expired, muted, and active colours for free. Accent fills use the
   existing spice orange `#f07818` and hot highlight `#ffb35c`.
3. **CSS shapes first, text glyphs last.** Build each icon from
   `::before` and `::after`, borders, `clip-path`, and gradients.
   Unicode geometric characters render differently per platform font,
   so they stay out of the core set. The compass diamond already
   proves the CSS route in this codebase.
4. **Two pseudo-elements maximum per icon.** If a shape needs a third
   part, simplify the shape. HUD icons read at a glance or they fail.
5. **Icon plus label, always.** No icon-only slot. Screen readers get
   `aria-hidden="true"` on the icon span, and the visible label stays
   the accessible name.
6. **Pointer-events stay none.** Icons are paint only, inside the
   existing click-through root at z-index 40.
7. **Motion reuses existing keyframes.** Spice pulse, timer critical
   pulse, and ability flash already animate. Icons join those
   animations through colour and scale inheritance. Add no new
   animation loops. The `prefers-reduced-motion` block already covers
   the parent classes.

## 3. Icon set

| Icon | Class | Shape recipe | Reads as |
|---|---|---|---|
| Spice bloom | `.sandworm-hud-icon-spice` | Rotated square outline, filled dot centre | A bloom seen from above, matches compass diamond |
| Timer | `.sandworm-hud-icon-time` | Circle outline, two hands from centre | Clock face |
| Speed | `.sandworm-hud-icon-speed` | Three stacked chevrons pointing right | Forward motion, wind lines |
| Sound on | `.sandworm-hud-icon-sound` | Small triangle plus two arc borders | Speaker with waves |
| Sound off | `.sandworm-hud-icon-sound-off` | Triangle plus diagonal slash | Speaker crossed out |
| 1 Sand Sweep | `.sandworm-hud-icon-sweep` | Wide shallow arc, flat base line | A sweep across the dune face |
| 2 Spice Ribbon | `.sandworm-hud-icon-ribbon` | Two offset wavy bars via skewed borders | A ribbon trail |
| 3 Spice Bloom | `.sandworm-hud-icon-bloom` | Four-petal cross of rotated squares | Open bloom, bigger sibling of spice icon |
| 4 Crystal Shards | `.sandworm-hud-icon-shards` | Three triangles of uneven height | Crystal cluster |
| 5 Sand Vortex | `.sandworm-hud-icon-vortex` | Concentric broken rings, conic gradient mask | Swirling funnel |
| Message mark | `.sandworm-hud-icon-message` | Small diamond centred on each rule | Announcement ornament, ties to compass |

Ability icons sit between the key number and the name, so each row
reads key, icon, name. The active row already gets an orange left
border and tint. The icon turns spice orange in that row and flashes
with the row through `currentColor`.

## 4. Shared CSS base

Paste into the `CSS` template string in hud.js, after
`.sandworm-hud-label`. One base class, one modifier per icon.

```css
.sandworm-hud-icon {
  position: relative;
  display: inline-block;
  width: 16px;
  height: 16px;
  flex: none;
  vertical-align: -3px;
  margin-right: 8px;
  color: inherit;
}
.sandworm-hud-icon::before,
.sandworm-hud-icon::after {
  content: "";
  position: absolute;
  box-sizing: border-box;
}
```

Label rows become flex so icon and text align on one baseline:

```css
.sandworm-hud-label {
  display: flex;
  align-items: center;
}
.sandworm-hud-timer .sandworm-hud-label { justify-content: center; }
.sandworm-hud-speed .sandworm-hud-label { justify-content: flex-end; }
```

Speed panel is right aligned, so its icon goes after the word Speed,
or the flex row flips with `flex-direction: row-reverse` and the
margin moves to `margin-left`. Pick row-reverse, it keeps DOM order
icon-then-label in every panel.

## 5. Per-icon CSS

Spice bloom, diamond outline plus centre dot:

```css
.sandworm-hud-icon-spice::before {
  inset: 3px;
  border: 1.5px solid #f07818;
  transform: rotate(45deg);
}
.sandworm-hud-icon-spice::after {
  inset: 6px;
  background: #ffb35c;
  border-radius: 50%;
}
```

Timer, circle plus hands. Hands are one pseudo-element with a
border trick, minute hand up, hour hand right:

```css
.sandworm-hud-icon-time::before {
  inset: 1px;
  border: 1.5px solid currentColor;
  border-radius: 50%;
}
.sandworm-hud-icon-time::after {
  left: 7px;
  top: 3px;
  width: 5px;
  height: 5px;
  border-left: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
}
```

Speed, three chevrons from rotated bordered squares, clipped to the
right half by the box edge:

```css
.sandworm-hud-icon-speed::before,
.sandworm-hud-icon-speed::after {
  top: 4px;
  width: 8px;
  height: 8px;
  border-top: 1.5px solid currentColor;
  border-right: 1.5px solid currentColor;
  transform: rotate(45deg);
}
.sandworm-hud-icon-speed::before { left: 0; opacity: 0.45; }
.sandworm-hud-icon-speed::after { left: 6px; }
```

Two chevrons read cleaner at 16px than three. The faded trailing
chevron gives the speed feel.

Sound on and off. Speaker body is a clipped triangle plus stem,
waves are arc borders, off state swaps waves for a slash. The mute
line already toggles `.sandworm-hud-mute-off`, so the icon swap keys
off that same class and needs zero new JS state:

```css
.sandworm-hud-icon-sound::before {
  left: 1px;
  top: 5px;
  width: 7px;
  height: 6px;
  background: currentColor;
  clip-path: polygon(0 30%, 45% 30%, 100% 0, 100% 100%, 45% 70%, 0 70%);
}
.sandworm-hud-icon-sound::after {
  right: 0;
  top: 3px;
  width: 6px;
  height: 10px;
  border: 1.5px solid currentColor;
  border-left: none;
  border-radius: 0 8px 8px 0;
}
.sandworm-hud-mute-off .sandworm-hud-icon-sound::after {
  right: 2px;
  top: 1px;
  width: 1.5px;
  height: 14px;
  border: none;
  background: #f07818;
  transform: rotate(45deg);
}
```

Ability icons, one recipe each:

```css
/* 1 Sand Sweep: shallow arc over a base line */
.sandworm-hud-icon-sweep::before {
  left: 0; right: 0; top: 3px; height: 9px;
  border: 1.5px solid currentColor;
  border-bottom: none;
  border-radius: 16px 16px 0 0;
}
.sandworm-hud-icon-sweep::after {
  left: 0; right: 0; bottom: 2px; height: 1.5px;
  background: currentColor;
}

/* 2 Spice Ribbon: two skewed bars */
.sandworm-hud-icon-ribbon::before,
.sandworm-hud-icon-ribbon::after {
  left: 1px; right: 1px; height: 3px;
  border-top: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
  transform: skewX(-24deg);
}
.sandworm-hud-icon-ribbon::before { top: 3px; }
.sandworm-hud-icon-ribbon::after { bottom: 3px; opacity: 0.55; }

/* 3 Spice Bloom: four petals from one rotated square pair */
.sandworm-hud-icon-bloom::before,
.sandworm-hud-icon-bloom::after {
  inset: 3px;
  border: 1.5px solid currentColor;
}
.sandworm-hud-icon-bloom::after { transform: rotate(45deg); }

/* 4 Crystal Shards: three peaks via clip-path */
.sandworm-hud-icon-shards::before {
  inset: 1px 0;
  background: currentColor;
  clip-path: polygon(8% 100%, 26% 30%, 40% 100%, 54% 8%,
    70% 100%, 82% 44%, 94% 100%);
}

/* 5 Sand Vortex: broken ring, conic gradient */
.sandworm-hud-icon-vortex::before {
  inset: 1px;
  border-radius: 50%;
  background: conic-gradient(from 20deg,
    currentColor 0 70%, transparent 70% 100%);
  -webkit-mask: radial-gradient(closest-side,
    transparent 62%, #000 63%);
  mask: radial-gradient(closest-side, transparent 62%, #000 63%);
}
.sandworm-hud-icon-vortex::after {
  inset: 6px;
  border-radius: 50%;
  background: currentColor;
}
```

Message ornament, a diamond riding each announcement rule. The
message block already has top and bottom borders, so the diamonds
position against those edges:

```css
.sandworm-hud-message::before,
.sandworm-hud-message::after {
  content: "";
  position: absolute;
  left: 50%;
  width: 7px;
  height: 7px;
  background: #f07818;
  transform: translateX(-50%) rotate(45deg);
}
.sandworm-hud-message::before { top: -4px; }
.sandworm-hud-message::after { bottom: -4px; }
```

Check first whether `.sandworm-hud-message` pseudo-elements are
free. In current hud.js they are. The message block needs
`position: absolute` already set, which it has, so the diamonds
anchor correctly.

## 6. DOM changes, minimal

`statBlock()` gains an optional icon class. It already builds label,
value, and rule in one place, so three panels get icons from one
edit:

```js
function statBlock(className, label, iconClass) {
  const block = el('div', `sandworm-hud-block ${className}`);
  const labelNode = el('div', 'sandworm-hud-label');
  const icon = el('span', `sandworm-hud-icon ${iconClass}`);
  icon.setAttribute('aria-hidden', 'true');
  labelNode.append(icon, document.createTextNode(label));
  // value and rule append as today
}
```

Ability rows gain an icon span between key and name. `ABILITIES`
grows a third field per row, the icon class. Row flex already exists,
so alignment comes free. Change `align-items: baseline` to `center`
on the row, or the 16px icon sits high against 11px text.

Mute line gains the sound icon span before its text. `update()`
writes `textContent` on the mute node today, which would erase the
icon span. Split the mute node into icon span plus text span, and
point the existing write at the text span. Same pattern as the speed
value and its unit span, which already survives writes that way.

No API change. `update()`, `showMessage()`, `setVisible()`, and
`dispose()` keep their shapes. Icon state rides existing classes:
timer tiers, mute-off, ability active and flash, spice pulse.

## 7. States and colour

| State | Icon behaviour | Mechanism |
|---|---|---|
| Timer warn, low, critical, expired | Clock hands and ring shift with label colour | `currentColor` inheritance |
| Spice collect pulse | Diamond glows with panel | Existing pulse keyframes, add icon to the value glow selector if wanted |
| Ability active | Icon turns spice orange | `.sandworm-hud-ability-active .sandworm-hud-icon { color: #f07818; }` |
| Ability flash | Icon flashes with row text | Row colour animation plus inheritance |
| Muted | Waves swap to orange slash | `.sandworm-hud-mute-off` selector, section 5 |
| Reduced motion | No new motion to disable | Icons add zero keyframes |

Contrast check: sand `#f2e3c2` label colour at 0.72 alpha on the ink
panel already passes for 10px text in the current build. Icons at
1.5px stroke in the same colour read at equal strength. Spice orange
on ink is the established accent and stays reserved for spice,
active, and alert states, so orange keeps meaning one thing: pay
attention here.

## 8. Responsive and performance

- Under 720px, icon box drops to 14px and margin to 6px, inside the
  existing media query. Stroke stays 1.5px, thinner strokes vanish
  over bright sand.
- Cost is eleven small DOM nodes and roughly ninety lines of CSS.
  No layout thrash: icons are fixed-size flex children, values keep
  tabular numerals, panel widths keep their `min-width`.
- Panel width check: spice and speed panels gain about 24px of label
  row. `min-width: 118px` already covers label plus icon at current
  letter spacing. Verify in screenshot, widen to 132px only if the
  value row starts crowding the rule.
- Backdrop blur cost is unchanged. Icons paint inside panels that
  already blur.

## 9. Build order

1. Base class plus label flex, spice, time, and speed icons.
   Screenshot gate: ride POV, three panels, icons aligned with
   labels, timer centred, speed row flipped cleanly.
2. Sound icon plus mute node split. Gate: press M twice, icon swaps
   waves to slash and back, text intact both ways.
3. Five ability icons plus row alignment. Gate: keys 1 to 5, each
   row flashes, active icon orange, names unmoved.
4. Message diamonds. Gate: announcement screenshot, diamonds centred
   on both rules, no clipping at the panel edge.
5. Small-screen pass at 720px and below, plus reduced-motion check.

Rollback at any step is deleting the icon spans and their CSS block.
Text labels never depended on icons, so the HUD stays whole.

## 10. Risks and open calls

- Compass and timer still collide top centre, flagged in
  `r5-18-hud.md`. Icons widen nothing vertically, so this plan
  neither worsens nor fixes that overlap. Settle the timer position
  before judging timer icon alignment in a full HUD screenshot.
- `clip-path` and `mask` support is broad in current Chrome, which
  is the target browser for POV checks. The vortex ring is the only
  mask user. Fallback if it renders solid: swap to a bordered circle
  with a gap cut by a panel-coloured overlay square. Screenshot
  decides.
- Ability icon meanings are invented from names. Sand Sweep arc and
  Crystal Shards peaks read plainly. Ribbon and Vortex are the
  abstract pair. If a playtest shows confusion, the fix is a shape
  swap in one CSS block, labels untouched.
- Letter spacing 0.32em on labels plus icon margin can look loose.
  Tighten icon margin to 6px if the screenshot says so. One value,
  three panels.
