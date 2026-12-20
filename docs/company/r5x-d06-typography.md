# R5X D06 Typography

Dept D6 UI typography. Dune aesthetic type plan. System fonts only.

## 1. Intent

Type should feel carved, imperial, and sparse. Big titles sit like stone inscriptions. Small labels read like instrument markings on a stillsuit. Body copy stays plain and fast to read.

Three voices carry the whole UI:

1. Monument: large serif display for title, chapter, and victory text.
2. Instrument: clean sans for HUD, menus, buttons, and body copy.
3. Telemetry: monospace for numbers, coordinates, timers, and debug readouts.

No webfonts. No font downloads. No layout shift from late font loading.

## 2. System font stacks

```css
:root {
  --font-display: Georgia, "Times New Roman", Times, serif;
  --font-ui: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
    "Helvetica Neue", Helvetica, Arial, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
    "Liberation Mono", monospace;
}
```

Notes:

- Georgia gives the epic serif feel on macOS and Windows. Times New Roman is the fallback with the same carved, formal tone.
- The UI stack uses the native sans on each platform. It stays legible at small sizes and matches player expectations for controls.
- The mono stack keeps digits in fixed columns. Timers and scores stop jittering as values change.
- Never add a font file to the build for this plan. If a platform lacks Georgia, the fallback still holds the hierarchy through size, spacing, and case.

## 3. Type scale

Use a restrained scale. Fewer sizes read as more confident.

| Token | Size | Line height | Weight | Tracking | Use |
|---|---|---|---|---|---|
| display-xl | clamp(3rem, 9vw, 7rem) | 0.95 | 400 | 0.08em | Main title |
| display-lg | clamp(2rem, 5vw, 3.5rem) | 1.05 | 400 | 0.06em | Chapter, win, lose |
| display-md | clamp(1.5rem, 3vw, 2.25rem) | 1.15 | 400 | 0.04em | Section headings |
| heading | 1.25rem | 1.3 | 600 | 0.02em | Panel headings |
| body | 1rem | 1.6 | 400 | 0 | Menus, help, lore |
| body-sm | 0.875rem | 1.55 | 400 | 0 | Secondary copy |
| label | 0.75rem | 1.4 | 600 | 0.18em | Eyebrows, HUD labels |
| caption | 0.75rem | 1.45 | 400 | 0.02em | Hints, footnotes |
| mono-lg | 1.5rem | 1.2 | 600 | 0.02em | Speed, score |
| mono | 0.875rem | 1.5 | 400 | 0 | Coordinates, timers |

Rules:

- Display text uses uppercase with wide tracking. It should feel spaced like letters cut into a wall.
- Body text uses sentence case. Uppercase body copy slows reading and kills the contrast with display text.
- Labels use uppercase, small size, and wide tracking. That one treatment signals system information everywhere.
- Minimum text size is 0.75rem. Nothing important goes smaller.
- Line length for body copy caps at 62ch. Long lines over sand imagery tire the eye.

## 4. Hierarchy by screen

### Title screen

- Eyebrow label above the title. Example: ARRAKIS // SECTOR 06
- Title in display-xl, uppercase, centered, sand pale color.
- Subtitle in body, centered, max width 48ch, lower contrast.
- Menu items in heading size, uppercase, tracking 0.12em.
- Selected menu item gains weight 700, full opacity, and a thin rule or marker to its left. Color alone never carries selection.

### HUD

- Labels in label token. Values in mono-lg or mono.
- Pair each label directly above or left of its value. Keep pairs grouped with tight spacing inside the group and wide spacing between groups.
- Speed, distance, and score use tabular figures where the platform supports them.

```css
.hud-value {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}
```

- Warnings use label token at weight 700 plus an icon or border. Weight and shape carry urgency along with color.

### Pause and settings

- Panel heading in display-md or heading.
- Row labels in body. Row values in mono.
- Helper text in caption, placed under the control it explains.
- Key bindings in mono, uppercase, inside a bordered chip with padding.

### Lore and help panels

- Heading in display-md, uppercase.
- Body in body token, left aligned, max width 62ch.
- Pull quotes in Georgia italic at 1.25rem, line height 1.5, with a left border in spice orange or sand.
- Lists use short lines with generous row spacing. Dense walls of text break the sparse mood and raise reading load.

### End screens

- Result word in display-lg. Examples: SURVIVED, CONSUMED, ESCAPED.
- Stats in mono with label pairs, aligned in a clean column.
- One primary action in heading size. Secondary actions in body-sm.

## 5. Color pairing for type

Typography needs contrast against bright sand and dark rock. Use shadow and scrim before reaching for heavier weight.

| Role | Suggested color | Use |
|---|---|---|
| Sand pale | #F2E6CF | Display text on dark or scrim |
| Bone | #EDE6D6 | Body text on dark panels |
| Dust | #C9B896 | Secondary text, captions |
| Ink | #1A140D | Text on pale panels |
| Spice | #E07B2A | Accent labels, selected markers, warnings |
| Blood rust | #B33A2B | Danger text with icon or border |

Rules:

- Body text needs a contrast ratio of at least 4.5 to 1 against its background.
- Large display text needs at least 3 to 1.
- Text over gameplay gets a soft dark scrim or a text shadow. Test over the brightest sand frame and the darkest rock frame.

```css
.text-over-world {
  text-shadow: 0 1px 12px rgb(0 0 0 / 0.55), 0 1px 2px rgb(0 0 0 / 0.8);
}
```

- Spice orange is an accent. Long copy in spice orange reads as alarm and fatigues fast.

## 6. Spacing rhythm

- Use a 4px base unit. Gaps land on 4, 8, 12, 16, 24, 32, 48, 64.
- Eyebrow to title gap: 16px.
- Title to subtitle gap: 20px.
- Heading to body gap: 12px.
- Paragraph gap: 16px.
- Label to value gap: 4px.
- Panel padding: 24px desktop, 16px small screens.
- Menu item vertical padding: 12px. Touch and click targets stay at least 44px tall.

White space does the luxury work. Crowded type reads cheap even with a good serif.

## 7. Case, punctuation, and voice

- Display and labels: uppercase.
- Buttons: uppercase, tracking 0.12em, weight 600.
- Body: sentence case.
- Separators in labels: use // or a middle dot. Example: WORM SIGN // 240M
- Numbers: plain digits with units attached. Example: 42m/s, 1,240 pts, 03:17
- Avoid exclamation marks in system text. The desert stays calm. Danger copy stays short and factual.
- Copy length: HUD labels one or two words. Button text one to three words. Help lines one sentence each.

## 8. Responsive behavior

- Display sizes use clamp so titles scale with viewport width and stop at sane limits.
- Under 640px width, HUD label tracking drops to 0.12em and mono-lg drops to 1.25rem. Groups stack in one column where needed.
- Never shrink body text below 0.875rem on small screens. Cut words before cutting size.
- Respect player zoom and text scaling. Layouts must survive 200 percent zoom without clipped labels.

## 9. Accessibility

- Left align body copy. Center only titles, subtitles, and short menu lists.
- Line height stays at or above 1.5 for body copy.
- Avoid italic for long copy. Reserve italic for short quotes.
- Avoid justified text. Ragged right edge keeps word spacing even.
- Focus states need a visible outline plus weight change. Keyboard players must see position at a glance.
- Screen reader labels carry full meaning where visual labels are terse. Visual: WORM SIGN. Accessible name: Worm sign, 240 metres away.

## 10. Implementation tokens

```css
:root {
  --font-display: Georgia, "Times New Roman", Times, serif;
  --font-ui: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
    "Helvetica Neue", Helvetica, Arial, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
    "Liberation Mono", monospace;

  --text-display-xl: clamp(3rem, 9vw, 7rem);
  --text-display-lg: clamp(2rem, 5vw, 3.5rem);
  --text-display-md: clamp(1.5rem, 3vw, 2.25rem);
  --text-heading: 1.25rem;
  --text-body: 1rem;
  --text-body-sm: 0.875rem;
  --text-label: 0.75rem;
  --text-caption: 0.75rem;

  --tracking-display: 0.08em;
  --tracking-label: 0.18em;
  --tracking-button: 0.12em;
}

.display {
  font-family: var(--font-display);
  text-transform: uppercase;
  letter-spacing: var(--tracking-display);
  line-height: 0.95;
}

.label {
  font-family: var(--font-ui);
  font-size: var(--text-label);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: var(--tracking-label);
}

.body {
  font-family: var(--font-ui);
  font-size: var(--text-body);
  line-height: 1.6;
  max-width: 62ch;
}

.mono {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}
```

## 11. Checks before ship

- Screenshot title, HUD, pause, help, and end screens on macOS and Windows. Georgia and Segoe UI rendering differ. Hierarchy must hold on both.
- Screenshot the same screens at 375px width and at 200 percent zoom.
- Check every text element over brightest sand and darkest rock frames for contrast.
- Confirm no font files ship in the build and no network font requests fire.
- Confirm timers and scores hold column width while counting.
- Read all HUD and button copy aloud. Cut any label past two words where a shorter word exists.

## 12. Summary

Serif for myth. Sans for control. Mono for telemetry. Wide tracking and white space create the Dune feel, so the build needs zero font downloads and stays fast on every platform.
