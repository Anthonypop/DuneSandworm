# F10 QA: Anthony playtest script

Dept F, QA and Screenshot. One step at a time. A step passes only with a screenshot from Anthony Chrome. Send the screenshot plus one line: PASS or FAIL, then what looks wrong.

Setup, every step:

1. Open https://dunesandworm.vercel.app in desktop Chrome. Hard reload: Ctrl+Shift+R on Windows, Cmd+Shift+R on Mac.
2. Pick Medium quality. Wait for the loading bar to finish.
3. Screenshot the title before clicking. Check: title reads SANDWORM, controls card is readable, scene behind is lit.
4. Click the desert once to take the mouse. Esc releases the mouse.

Stop rule: black or near black 3D scene at any step means stop. Screenshot it, press F2, screenshot the debug panel too, send both. Then open the same link with ?safe=1 added at the end and repeat the step. Report which one rendered.

## Step 1: Snow base (already passed Dec 20, 18:41 HKT)

Quick recheck only if the CEO asks.

1. Click in. Hold W for 5 seconds.
2. Hold A for 2 seconds, then D for 2 seconds.
3. Pass: white snow dunes lit by sun, rider moves downhill, track forms behind, camera follows. Screenshot while moving.

## Step 2: Sand palette

1. Click in. Hold W for 5 seconds, straight.
2. Mouse look left, then right, then up at the sky.
3. Scroll out to zoom away, scroll in to zoom close.
4. Pass: sand reads warm tan and orange, sky reads desert blue to warm horizon, no blue snow tint on the ground, no black frame. Screenshot 1: ground close. Screenshot 2: horizon and sky.

## Step 3: Worm, rider, scarf

1. Click in. Hold W for 5 seconds.
2. Hold A for 3 seconds to carve left. Hold D for 3 seconds to carve right.
3. Tap Space once at speed. Watch the full arc and landing.
4. Pass: giant ringed worm under the rider, head ahead, body trails behind and bends with the turn, rider stands on the back, scarf streams behind, trench and spray behind the worm, landing keeps riding. Screenshot 1: mid carve from behind. Screenshot 2: mid breach in the air.

## Step 4: Title and HUD

1. Reload the page. Screenshot the title before clicking.
2. Click in. Hold W for 5 seconds.
3. Pass: HUD shows speed, spice count, timer counting down from 120, compass at top. Text is sharp and readable over sand. Nothing covers the centre of the screen. Screenshot while riding.

## Step 5: Abilities and spice

1. Click in. Follow the compass toward the glowing spice bloom. Ride through it.
2. Press 1, wait 2 seconds. Press 2 and hold 2 seconds. Press 3, wait 2 seconds. Press 4, wait 2 seconds. Press 5, wait 2 seconds.
3. Tap Space once. Press M, then M again. Press R.
4. Pass: spice count goes up by 1 with a chime and message, each ability shows sand or spice orange effects, breach whoosh plays, M silences and restores sound, R resets spice to 0 and timer to 120. Screenshot 1: riding through a spice bloom. Screenshot 2: one ability firing.

## Step 6: Pre-ship full run

1. Reload. Pick Medium. Click in.
2. Play one full run: collect spice, use Space, use abilities 1 to 5, steer with A and D, sprint with Shift, brake with S.
3. Press F1. Screenshot settings. Press F1 again to close.
4. Pass: run stays smooth, no black frames, no frozen timer, win or time up message shows at the end, R starts a clean run. Screenshot 1: best riding moment. Screenshot 2: end message.

## Reply format

Copy this, fill it in, attach the screenshots:

Step:
Result: PASS / FAIL
Screenshots: attached
Wrong thing, one line:
Felt smooth: yes / no
