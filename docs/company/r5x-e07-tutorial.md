# E7 Tutorial Hints: Hint Sequence

Scope: words and order only. This note is the only file written.

## Rule

Show one hint at a time.
Keep each hint short.
Move on when the player does the action.
Skip a hint if the player already did it.
Never block the ride. Never pause the clock for a hint.
Stop all tutorial hints after the last one. The game then stays clean.

## Sequence

| Step | Show when | Hint words | Done when |
| --- | --- | --- | --- |
| 1 | Ride starts | Click the desert to ride. | Mouse is locked |
| 2 | Step 1 done | Move the mouse to look. Press A or D to steer. | Player steers once |
| 3 | Step 2 done | Hold W to go faster. | Player holds W for 1 second |
| 4 | Step 3 done | Ride through the glowing spice. Gather 12 before time runs out. | Player gathers 1 spice |
| 5 | First spice gathered | Follow the compass mark to the next spice. | Player gathers 2 more spice |
| 6 | Step 5 done, or 30 seconds in | Press Space to breach. The worm will leap from the sand. | Player breaches once |
| 7 | Step 6 done | Hold Shift with W for full speed. Press S to slow down. | Player uses Shift or S once |
| 8 | Step 7 done | Press 1 to 5 for sand abilities. Hold 2 to keep its ribbon going. | Player uses any ability once |
| 9 | Step 8 done | Scroll to move the camera. Press R to restart. Press M for sound on or off. | 6 seconds pass, or player uses one of these |
| 10 | Step 9 done | You know the ride. Gather the spice. | 4 seconds pass, then hide for good |

## If the player gets stuck

- No click after 8 seconds: keep step 1 up. Add one line under it: "Click once. Then move the mouse."
- No steer after 10 seconds: keep step 2 up. Make A and D bold.
- No spice after 25 seconds: show step 5 early. The compass mark is the help the player needs most.
- Player breaches before step 6: mark step 6 done. Do not teach it again.
- Player uses an ability before step 8: mark step 8 done.
- Player restarts with R: do not replay hints already done. Start at the first step not yet done.
- Time runs out or player wins: clear the hint at once. Show only the end words.

## Touch words

Use the same order. Swap the words only.

1. Tap to ride.
2. Hold Left or Right to steer.
3. Hold Boost to go faster.
4. Ride through the glowing spice. Gather 12 before time runs out.
5. Follow the compass mark to the next spice.
6. Tap Breach. The worm will leap from the sand.
7. Hold Boost to sprint. Hold Brake to slow down.
8. Tap the ability button. Tap again to change ability. Hold it on Ribbon.
9. You know the ride. Gather the spice.

## Style

- Plain words. One idea per line. Two lines at most.
- Key names in bold: **W**, **Space**, **Shift**.
- Place hints low on screen, clear of the compass and the spice count.
- Fade in fast. Fade out slow. No bounce, no shake.
- Each hint stays at least 2.5 seconds, even if the player acts fast. Fast players still get to read it.
- A done step needs no praise text. The next hint is the reward.
