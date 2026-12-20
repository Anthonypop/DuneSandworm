# F7 Browser Matrix: WebGPU Browser Notes

Source: `README.md`, sections "Browser needs", "Quality presets", and
"Controls". This note records only what the README states. Browsers the
README does not name are marked as not named, with no support claim
either way.

## Matrix

| Browser or platform | README position | Notes |
|---|---|---|
| Chrome on desktop, current version | Supported | Listed under "Browser needs". |
| Edge on desktop, current version | Supported | Listed under "Browser needs". |
| Other desktop browsers | Not named | The README makes no claim for them. |
| Touch screens | Playable with limits | On-screen buttons steer, boost, brake, and breach. One ability button casts abilities 1 to 5 in turn. |
| Desktop with keyboard and mouse | Full ride | The README calls this the full experience. Click once to lock the mouse, Esc releases it. |

## Hard requirements

- WebGPU support is required.
- Hardware acceleration must be turned on in browser settings.
- A discrete GPU or a recent integrated GPU gives the smoothest ride.
- There is no WebGL fallback. A browser without WebGPU cannot run the
  game through a fallback path.

## When WebGPU is missing

- The boot screen names the failing stage.
- The boot screen gives plain next steps.
- First check: confirm hardware acceleration is on in browser
  settings, then reload.

## Performance notes tied to hardware

Quality presets are picked on the title screen, Medium is the default,
and the pick is saved for the next load.

| Preset | Best for, per README |
|---|---|
| Low | Older laptops and integrated graphics. Lower render scale and lighter effects. |
| Medium | Most desktop machines. Balanced detail and frame rate. |
| High | Strong discrete GPUs. Full detail and effects. |

- Medium aims to run well on a mid range GPU.
- If the game feels slow, drop one preset and reload.
- The F1 settings overlay exposes live sliders for fine tuning.

## Gaps in the README

- No minimum browser version numbers are given beyond "current
  version".
- No operating system list is given.
- No mobile browser is named, even though touch controls exist.
- No test results per browser or GPU are recorded.
