# Employee 28, Screenshot QA, Round 4 SANDWORM

Owner of this file: Employee 28, Screenshot QA.
Source plan: COMPANY.md in this tree.
Scope of this report: the screenshot gate list for every step, the exact shots the parent takes in Anthony Chrome, the local title and fallback shot method, and plain word pass rules. This report changes no code.

## The one hard rule

A green build is never proof the game plays. A HUD on a black screen is never proof either. Anthony already got that black screenshot in rounds 1 to 3. The only render proof at any gate is a screenshot taken by the parent agent in Anthony Chrome, on the live page for that exact commit. Local shots in this report cover the page title and the no GPU fallback screen only. They support a gate. They never pass a gate alone.

Every step follows the same order:

1. The step lands as its own commit and gets pushed.
2. Employee 27 confirms the live deploy serves that commit.
3. The parent opens the live page in Anthony Chrome and takes the shots listed for that step below.
4. Employee 28 reads the shots against the pass rules in this file and writes PASS or FAIL with one plain sentence of reason.
5. PASS means the step becomes the new last green commit. FAIL means revert to the last green commit and redo the step smaller, per COMPANY.md.

## Shot standards for every parent Chrome shot

These rules apply to every shot in the gate list. A shot that breaks them gets retaken before anyone judges it.

- Full Chrome window, no crop. The tab bar and address bar stay visible in at least the first shot of each gate, so the page title and the live URL are on record.
- One gate, one commit, one sitting. All shots in a gate come from the same page load session unless a shot below says reload.
- Wait for the boot screen to fully fade, then wait 5 more seconds before the first gameplay shot. A shot with the boot bar still on screen proves loading only.
- Click the canvas once to enter pointer lock before any movement shot. The hint line at the bottom reads click to look, wasd to move, f1 for settings in the step 1 copy.
- Movement shots come in pairs. Shot one at rest, shot two while the key is still held after about 3 seconds of movement. One still frame cannot prove the character moves. The pair can, because the character, the camera, and the ground features sit in different places.
- Keep the same window size across a gate, and reuse the step 1 window size at later gates when possible. Same size makes before and after frames easy to compare.
- File names follow one pattern so shots sort by step: `r4-step<step>-<shot letter>-<short commit>.png`, saved under `docs/company/shots/`. Example: `r4-step1-b-spawn-25e6800.png`.
- Each gate record lists: step, commit hash, live URL, date and time in Hong Kong time, Chrome version, shot file names, verdict, and one sentence of reason. Employee 28 writes the verdict. The parent supplies the shots and the session facts.

## The standard shot set

Later gates reuse these letters. Each step section says which letters it needs and what changes.

- Shot T, title: full Chrome window on first load, tab bar visible, boot screen up. Proves the tab title text and the boot wordmark text for that commit.
- Shot A, spawn idle: boot gone, 5 second wait done, no keys pressed, character standing in frame with ground, sky, and horizon all visible.
- Shot B, walk pair: frame at rest, then W held for about 3 seconds, second frame taken with W still down.
- Shot C, surf: right mouse button held while moving forward for about 3 seconds, frame taken mid surf with the wake or trench trailing behind the character.
- Shot D, spell set: one frame per spell key, keys 1 to 5, each frame taken while that spell effect is on screen. Key 2 is a held cast, so the frame happens with key 2 still down.
- Shot E, overlay: F1 pressed, settings and performance overlay open over live gameplay, frame taken with the game still visible behind the panel.
- Shot F, close character: mouse wheel zoomed in as far as it goes, character large in frame, taken at rest, plus one more frame mid walk if the step touches cloth or scarf motion.

## Gate list per step

### Step 1, 1:1 copy

Commit under test: 25e6800fe9677f2f644f52c3c81adebe1ada058c, pushed to Anthonypop/DuneSandworm main. Only package name, page title, and README note differ from the Snow Flow original.

Parent Chrome shots needed, in order:

1. Shot T. Tab title must read `SANDWORM step 1 snowflow copy`. Boot wordmark still reads SNOWFLOW with the tagline a study in snow. That is correct for a 1:1 copy.
2. Shot A, spawn idle. Snow terrain fills the lower frame, sky fills the upper frame, horizon line sits between them, character stands on the snow with a shadow.
3. Shot B, walk pair. Second frame shows the character and camera clearly moved from the first frame.
4. Shot C, surf. Wake trails behind the character and spray kicks up at the feet.
5. Shot E, overlay. Panel opens over the live scene and the numbers are readable.

Pass in plain words: the snow scene renders, the character stands on it, the character moves when W is held, surf leaves a wake, and the overlay opens. Any black frame, any flat single colour frame, a stuck boot screen, or the WebGPU fallback message on screen means FAIL and the step 1 gate stays shut.

### Step 2, palette only

Snow colours become sand, sky becomes desert. No structural change. Colour bearing settings values only, each reviewed line by line.

Parent Chrome shots needed, in order:

1. Shot A, spawn idle, framed as close to the step 1 spawn frame as the parent can manage. This frame is the before and after comparison against step 1.
2. Shot B, walk pair on sand.
3. Shot C, surf, trench and wake visible in sand tones.
4. Shot D, spell set, keys 1 to 5. Spells keep their step 1 colours at this gate. The point is proving the palette change broke no spell render.
5. Shot E, overlay, same as step 1.

Pass in plain words: ground reads as sand from feet to horizon, sky reads as desert sky, the character looks the same as step 1, movement and surf and spells all still render. Leftover snow white ground patches, a snow blue sky, a black frame, or a missing character means FAIL, revert to 25e6800, redo smaller.

### Step 3a, title and HUD text and UI reskin

Text and CSS only, zero logic change. Boot text from Employee 6 lands here too.

Parent Chrome shots needed, in order:

1. Shot T. New tab title readable in the tab bar, new boot wordmark and tagline readable on the boot screen.
2. Shot A, spawn idle, with the bottom hint line visible and readable in its new wording.
3. Shot E, overlay open, header text in new wording, panel readable over live gameplay.
4. Shot B, walk pair. The reskin must leave movement untouched, and the pair proves it.

Pass in plain words: every visible word belongs to SANDWORM, no SNOWFLOW or snow wording survives on screen, text stays readable against the scene, and the character still walks. Old wording anywhere on screen, unreadable text, or broken movement means FAIL, revert to last green.

### Step 3b, character stillsuit palette and scarf

Stillsuit palette constants from Employee 17, scarf colour and length constants from Employee 18.

Parent Chrome shots needed, in order:

1. Shot F, close character at rest. Suit colours, scarf, and silhouette fill the frame.
2. Shot F second frame, mid walk, scarf in motion.
3. Shot A, spawn idle at normal zoom. The character must still read clearly against the sand at gameplay distance.
4. Shot C, surf. Suit and scarf hold up at surf speed with spray around the feet.

Pass in plain words: the suit reads as a stillsuit palette, the scarf is present and moves with the walk, the character stays easy to spot against sand, and nothing clips through the body in a way a player would call broken. A character who vanishes into the sand colour, a missing scarf, or a black frame means FAIL, revert to last green.

### Step 3c, surf wake sand trench colours

Trench stamp colour from Employee 11, wake colours from Employee 19, trench depth proposal from Employee 10 if it lands in this step.

Parent Chrome shots needed, in order:

1. Shot C, surf mid run, trench trailing behind the character in frame.
2. One frame right after releasing the right mouse button, character stopped, camera turned with the mouse so the trench line behind is in view. This frame proves the trench stays in the ground after the surf ends.
3. Shot B, walk pair across the trench line. Footprints and ground contact still render over the trench.

Pass in plain words: the trench reads as disturbed sand, darker or rougher than the ground around it, it stays visible after stopping, and walking over it looks normal. A trench in snow white, a trench that vanishes the moment surf ends, or ground that turns black means FAIL, revert to last green.

### Step 3d, spells renamed and recoloured

Rename and recolour only, Employees 20 and 21. Sand spray colours land here.

Parent Chrome shots needed, in order:

1. Shot D, full spell set, keys 1 to 5, one frame each with the effect mid screen. Key 2 frame taken with the key held down.
2. Shot A, spawn idle after the spell set. The scene returns to clean sand with no leftover effect stuck on screen.
3. Shot E, overlay, if any spell name shows in the panel, the new name must be the one on screen.

Pass in plain words: all five spells fire, each effect shows its new colour family, spray reads as sand, and the ground looks clean again after. A spell that does nothing, an old water or crystal colour family still on screen, or an effect stuck after casting means FAIL, revert to last green.

### Step 3e, worm body added module

Added module only, reviewed diff, Employee 23.

Parent Chrome shots needed, in order:

1. One wide frame with the whole worm in view, head to tail, character also in frame for scale. Parent walks or zooms out until the full body fits.
2. One close frame of a mid body segment, surface detail and ground contact visible.
3. A movement pair, two frames about 3 seconds apart from the same camera spot, worm in a different position or pose in the second frame. This pair applies only if the worm moves in this step. If the worm ships still in 3e, the gate record says still by design and the pair is skipped.
4. Shot B, walk pair with the worm on screen. The added module must leave walking untouched.

Pass in plain words: the worm renders as one connected body, it sits in the sand with believable ground contact, the character still walks, and frame rate stays playable to the eye. A floating body, missing segments, a black frame, or a frozen scene means FAIL, revert to last green.

### Step 3f, riding mechanics small diff on surf state

Small diff on the surf state, Employee 24.

Parent Chrome shots needed, in order:

1. One frame mounted at rest, character on the worm, both in frame.
2. A riding pair, frame at rest mounted, then about 3 seconds of riding movement, second frame mid ride. Ground features must sit in different places between the two frames.
3. One frame right after dismount, character back on the sand, worm still in frame.
4. Shot C, plain surf after dismount. The old surf state must still work after the riding diff.

Pass in plain words: the character gets on, rides with the worm moving under them, gets off cleanly, and plain surf still works. A character stuck inside the worm body, a ride that never moves, or broken surf after dismount means FAIL, revert to last green.

### Step 3g, spice objective loop

Added module plus HUD text, Employee 25.

Parent Chrome shots needed, in order:

1. Shot A variant, spawn idle with the objective HUD visible at its starting value.
2. One frame at the spice objective itself, spice visible in the world and the character next to it.
3. One frame right after collecting, HUD value changed from frame 1, same HUD position.
4. If the loop has a completion state reachable in one sitting, one frame of that state. If completion takes longer than one sitting, the gate record says so and this frame moves to a later playtest.

Pass in plain words: the objective shows on the HUD, spice shows in the world, collecting changes the HUD number, and the scene keeps rendering through all of it. A HUD that never changes, invisible spice, or a frozen scene on collect means FAIL, revert to last green.

### Step 3h, procedural audio

Added module, mute safe, Employee 26. A screenshot cannot hear. This gate pairs shots with a written note from the parent.

Parent Chrome shots and note needed, in order:

1. Shot A, spawn idle, audio state indicator visible if the step adds one.
2. One frame with mute on, indicator showing muted, taken after pressing the mute control.
3. One frame with mute off again, indicator showing sound on.
4. Shot B, walk pair. Audio work must leave movement untouched.
5. Parent note in the gate record, plain words: sound heard during play, mute silenced it, unmute brought it back, and any crackle, delay, or volume problem noticed.

Pass in plain words: sound plays, mute silences it, unmute restores it, the indicator matches the real state in every frame, and walking still works. Silent play with the indicator showing sound on, a mute that fails, or broken movement means FAIL, revert to last green.

### Step 4, max shaders

Shaders only on a green playable game. Every shader change is its own commit with its own gate, same as step 3.

Parent Chrome shots needed per shader change, in order:

1. Shot A, spawn idle, framed to match the last green spawn frame.
2. Shot B, walk pair.
3. Shot C, surf with wake and spray.
4. Shot D, spell set if the shader touches spell, water, crystal, or spray rendering. Skipped only when the diff touches none of those, and the gate record says why.
5. Shot E, overlay, performance numbers readable. Employee 30 reads the frame rate from this frame.

Pass in plain words: the scene looks richer or sharper than last green in a way visible side by side, every system above still renders, and the overlay numbers stay in a playable range. Any black frame, any missing system, or a frame rate collapse means FAIL, revert to last green, redo smaller.

## Local title and fallback shot method

Local shots run on this VM or any plain browser with no WebGPU. They cover two things only: the page title and boot text, and the no GPU fallback screen. Both live in index.html as plain HTML and CSS, so they render with zero game code running. That is exactly why they prove nothing about gameplay.

Current facts from index.html at step 1, read line by line for this report:

- Tab title text: `SANDWORM step 1 snowflow copy`, in the title element in the head.
- Boot screen: wordmark SNOWFLOW, tagline a study in snow, progress bar, phase line starting at initialising.
- Fallback screen: the `nogpu` div, hidden by default with `display: none`, shown when the `show` class is added. Text reads: WebGPU is not available in this browser. SNOWFLOW requires a WebGPU-capable browser. Try Chrome 113+ on a desktop GPU.
- Hint line: click to look, wasd to move, f1 for settings.

Method, title and boot shot:

1. Serve the tree or open the built page in a local browser. Any static serve works. The game canvas can stay black in this shot. The shot target is the chrome of the page itself.
2. Screenshot the full browser window before touching anything. The tab bar shows the title text, the page shows the boot wordmark, tagline, bar, and phase line.
3. Check the title text in the shot against the title element in index.html for that commit, character for character. A mismatch means the served page is stale or the wrong build, and the shot gets retaken after fixing the serve.
4. After step 3a, the same shot checks the new SANDWORM title, wordmark, and tagline. Old SNOWFLOW wording in a local shot after 3a means FAIL for the reskin text check, even before the parent Chrome gate runs.

Method, fallback shot:

1. Open the same local page. A browser with no WebGPU shows the fallback on its own once boot fails. Headless and VM browsers usually land here, and that landing is the shot.
2. If the local browser has working WebGPU and the game boots instead, force the fallback for the shot with zero file changes: open DevTools console on the page and run `document.getElementById('nogpu').classList.add('show')`. The fallback div appears over the scene. Screenshot the full window. Reload clears it. No file changes, nothing to revert.
3. Check the fallback text in the shot: bold first line, plain second line, centred, readable, dark background. After step 3a the product name in the second line must read SANDWORM.
4. Record the method used in the gate record: natural no GPU landing, or console class toggle. The two look identical on screen, and the record keeps the proof honest.

What local shots prove: the title text shipped, the boot text shipped, the fallback screen exists and reads correctly. What they never prove: terrain, character, movement, spells, worm, or frame rate. Those belong to the parent Chrome shots alone.

## Pass and fail, plain words, every gate

PASS needs all of these true in the parent Chrome shots for that step:

- Ground fills the lower frame and sky fills the upper frame, with a horizon between them.
- The character is visible, standing on the ground, with a shadow.
- The walk pair shows real movement between the two frames.
- The system the step changed shows its new look or behaviour on screen.
- Every system from earlier steps that the gate list rechecks still renders.
- HUD, hint, and overlay text is readable where the gate asks for it.

FAIL is any one of these:

- A black frame, a white frame, or a flat single colour frame where gameplay belongs.
- The boot screen still up after the wait, or the WebGPU fallback message on a gameplay shot.
- The character missing, sunk into the ground, or floating above it.
- The walk pair frames identical in character and camera position.
- The changed system invisible, in its old colours, or in its old wording.
- An earlier system broken by the new step.

On FAIL: revert to the last green commit, write the failing frame name and one plain sentence in the gate record, redo the step smaller, and run the full gate list for that step again. No partial credit, no shipping on a build log, no shipping on a HUD over black. Playable first, great second.
