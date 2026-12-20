# R9-081 NaN safety audit: emergence math

Scope: dt, surf flag, spine history, texture upload, visibility flags.
Files read line by line: src/worm/worm.js, src/worm/wormGeometry.js,
src/character/controller.js, src/core/input.js, src/core/camera.js,
src/character/cloth.js, src/shaders/worm.fragment.wgsl,
src/shaders/worm.vertex.wgsl, src/shaders/lib/worm.wgsl, src/game/spice.js,
plus the frame loop in src/main.js and heightAt in src/terrain/heightfield.js.

## Verdict

The worm CPU spine has a real finite scan before upload, and that scan is the
strongest guard in the chain. Three holes still let a bad frame leave a visible
worm on screen: early returns that skip visibility enforcement, a terrain
height fallback that skips the emergence sink, and a release tail that keeps
the mesh visible for about 1.6 seconds after the surf button comes up.
Upstream, one NaN dt poisons controller and camera state permanently, because
their clamps pass NaN straight through. Cloth has the same permanent poison
shape once a particle goes NaN. Fix order: sanitize dt once in main.js, make
every worm early return hide the mesh, gate visibility on the held button,
give _writeSpine a finite ground fallback, and add recovery resets in
controller, camera, and cloth. All of it fits the single planned commit.

## Evidence

### dt chain

1. src/main.js:218-221 computes dtMs from performance.now, caps values over
   100 ms, and passes dt 0 under freezeTime. A negative or NaN dtMs passes
   through unchanged.
2. src/character/controller.js:117 clamps with
   Math.min(Math.max(dt, 1/240), 1/30). Math.max(NaN, x) returns NaN, so a
   NaN dt gives h = NaN. The comment at lines 115-116 claims a NaN guard.
   The code only guards dt 0. From there surf (line 123), position
   (lines 132-138), acceleration (lines 144-145), lean and carve
   (lines 152-153) all go NaN, and expDamp keeps NaN forever because
   target + (NaN - target) * k stays NaN (src/core/camera.js:236-238).
3. src/core/camera.js:110-217 update() has no dt guard at all. NaN dt makes
   distance, fov, roll, and groundLift NaN through expDamp, and pivot NaN
   through springDamp (lines 246-257, h = Math.min(dt, 1/45) keeps NaN).
   A NaN surf01 also reaches line 171, where Math.min(Math.max(NaN, 0), 1)
   returns NaN and the desired camera position goes NaN. That matches the
   camera clipping inside the worm and scarf symptom once state is poisoned.
4. src/worm/worm.js:217-218 handles dt correctly: non-finite or non-positive
   dt returns early, simDt clamps to 0.0001..0.1. The flaw sits in what the
   early return skips. See visibility below.
5. src/character/cloth.js:401-409 returns on dt 0, negative, and NaN through
   !(dt > 0). dt Infinity passes that check, h clamps to 1/30, and
   this._t += dt makes _t Infinity. Math.sin(Infinity) is NaN, so wind at
   lines 412-418 goes NaN and every free particle follows. Main caps dtMs at
   100, so Infinity needs a second caller or a future change. Cheap to close.
6. src/game/spice.js:54 guards dt with Number.isFinite. Clean.

### Surf flag

7. src/core/input.js:21, 68-75 sets input.surf from right mouse button while
   pointer locked. Pointer lock loss (lines 50-58) and window blur
   (lines 109-113) both clear it. Solid.
8. src/character/controller.js:120 copies input.surf into surfActive each
   frame. Boolean, always finite. The eased this.surf float at line 123 can
   go NaN from a NaN dt, and camera consumes that float as surf01. The worm
   reads the boolean (worm.js:224), which is the right choice.
9. Release tail: worm.js:224-230 decays _emerge at rate 2.6 after release,
   and _upload at line 145 shows the mesh while _emerge > 0.015. From 1.0
   that is ln(1/0.015)/2.6, about 1.62 s of visible mesh after release. The
   emergence sink at lines 194-196 buries most of that tail under the sand,
   so the visible part is brief. Anthony order says the worm only appears
   while holding right-click. The flag should enforce that literally.

### Spine history

10. worm.js:240-252 seeds 40 history points behind the head on a fresh press
    and unshifts new head points past 0.45 m of travel, capped at 220.
    Head target values get a finite check at line 238 before entering
    history. Good.
11. Teleport guard at line 246 clears history and reseeds the spine texture
    data, then returns through sync() with no upload and no visibility
    change. The GPU keeps drawing the previous spine texture that frame,
    and every later frame until a successful _writeSpine plus _upload.
12. _writeSpine (lines 157-214) guards its divisions with 1e-6 floors at
    lines 173, 182, and 200. A NaN inside history still spreads: cum goes
    NaN at line 164, lt goes NaN at line 174, and every station after the
    poisoned segment writes NaN. The upload scan catches it. History itself
    never gets cleared on that path, so each following frame rewrites NaN,
    reseeds, and uploads the seeded underground spine with visibility set
    from _emerge alone (lines 136-146). The worm stays buried, and it also
    stays stuck there until the next fresh press clears history at line 226.
13. Terrain height hole, the strongest floating slab candidate in this
    audit: lines 188-197 apply centre height and the emergence sink only
    inside if (Number.isFinite(groundY)). A NaN or Infinity heightAt result
    leaves y at the interpolated history height, near head height, with the
    sink skipped entirely. Full radius tube at head height, emergence
    ignored. seedSpine handles the same case with a fallback at line 112
    and _headTarget at line 154. _writeSpine is the one place missing it.
    heightAt itself (src/terrain/heightfield.js:169-205) returns NaN when
    x or z is NaN, or when heightCPU holds a NaN sample.
14. Right vector: lines 199-202 floor the length at 1e-6, so a zero length
    segment writes a zero right vector into row 1. The shader fallback
    covers zero. See item 17 for the NaN case.
15. Row 3 of the texture only gets written in seedSpine (lines 124-126).
    _writeSpine writes rows 0, 1, 2. Update seeds before the first write
    (line 236), so row 3 holds finite zeros. Safe today, fragile if a
    future path writes spine before seeding.

### Texture upload

16. _scanFinite (lines 130-135) checks all 96 x 4 x 4 floats before
    dataTex.update at line 144. On a bad value it reseeds once and rescans.
    A second failure hides the mesh and warns once (lines 139-143). This is
    the correct pattern. Its gap: _upload only runs when _writeSpine
    returns true (line 257). Every other path leaves the previous texture
    and the previous visibility flag in place.
17. Shader side, src/shaders/lib/worm.wgsl:13-17: wormSafeAxis returns the
    fallback when length < 1e-7. A NaN length fails that comparison, and
    v / max(NaN, 1e-8) stays NaN. The guard covers zero vectors and misses
    NaN vectors. Same shape in src/shaders/worm.fragment.wgsl:45 and 47,
    where normalize of a NaN vector gives NaN color, which reads as a black
    slab. The CPU scan is the only real barrier, so it must run on every
    path that can show the mesh.
18. wormGeometry.js builds static finite geometry. radiusAt floors its
    divisor at line 18. Profile values are literals. Clean.

### Visibility flags

19. Constructor hides the mesh (worm.js:39). warmUp sets _emerge = 1, seeds,
    uploads, and shows the mesh for pipeline compile, then sets _emerge = 0
    and hides it at lines 299-300. If any whenReady await at lines 296-298
    throws or hangs, the hide never runs and the seeded worm stands visible
    at spawn. That matches the gate failure shape: flat slab overhead at
    spawn, head away from camera. A try/finally closes it.
20. Early returns at lines 217, 223, 238, and 246 call sync() and return.
    sync() (lines 260-284) writes uniforms and never touches isVisible.
    A poisoned controller frame (line 223) therefore freezes the worm in
    whatever visibility state it already held, including fully visible.
21. The hidden branch at lines 231-235 requires _emerge <= 0.015 and surf
    released. While surf is held with _emerge still tiny, flow continues to
    _writeSpine and _upload, and line 145 decides visibility. Consistent.
22. Shadow and prepass casters register the same mesh (lines 47-49,
    82-94; src/render/shadows.js:153-161; src/render/depthPass.js:111-115).
    Both render lists hold the mesh permanently. Whether Babylon skips an
    isVisible false mesh inside a render target list needs a live check.
    If it draws, a hidden worm still writes shadow and prepass depth from
    a stale spine texture. The test section covers this.

### Cloth and scarf

23. cloth.js uses Infinity pinRate as the welded marker (lines 456, 495,
    558, 601-602). Intentional and consistent.
24. A NaN skin target copies into welded particles at lines 495-499, then
    solveLink (lines 592-612) computes d = NaN, the d < 1e-7 check fails,
    diff goes NaN, and neighbours inherit NaN. Anchors at lines 504-507
    keep NaN because pos += (target - pos) * w with pos NaN stays NaN.
    No scan and no reseed exist in cloth. One poisoned frame gives a
    permanent rigid or vanished scarf. Ground clamp at lines 580-582 also
    trusts heightAt: g NaN makes the comparison false, so particles fall
    through. Minor.
25. spice.js:38-46 _place guards facing and trusts position. A NaN position
    at restart writes a NaN target, and update then shows a left arrow and
    NaN distance. Cosmetic. Guard position the same way as line 56.

## Exact proposed change

One commit, five files, values included.

1. src/main.js frame loop, sanitize dt once at the source:
   replace lines 218-221 logic with
   const rawMs = now - prev; prev = now;
   const dtMs = Number.isFinite(rawMs) ? Math.min(Math.max(rawMs, 0), 100) : 0;
   const dt = S.freezeTime ? 0 : dtMs / 1000;
   Every downstream system then sees dt in 0..0.1, always finite.

2. src/character/controller.js:117, make the clamp NaN proof and add state
   recovery at the end of update():
   const raw = Number.isFinite(dt) ? dt : 0;
   const h = Math.min(Math.max(raw, 1 / 240), 1 / 30);
   Recovery, after line 157: if position, velocity, facing, surf, lean, or
   carve holds a non-finite value, set velocity to 0, surf, lean, carve,
   speed, speed01 to 0, facing to the last finite facing or 0, and
   position.y to groundY when finite, else 0. Keep position.x and
   position.z when finite, else 0. One bad frame then costs one frame.

3. src/core/camera.js:110, first line of update():
   const sdt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 30) : 0;
   and use sdt in place of dt through the method. Clamp surf01 once:
   const surfK = Number.isFinite(surf01) ? Math.min(Math.max(surf01, 0), 1) : 0;
   use surfK at lines 171 and 191. Ground probe at line 191: skip samples
   where groundAt returns non-finite. Same recovery idea as the controller:
   if pivot or distance goes non-finite, reset pivot to targetPos plus
   pivotHeight, pivotVel to 0, distance and distanceTarget to 6.2, fov to
   1.02, roll and groundLift to 0.

4. src/worm/worm.js, visibility discipline:
   a. Add _hide() { this.mesh.isVisible = false; } and call it before every
      early return at lines 217, 223, 238, and 246, plus when _writeSpine
      returns false at line 257.
   b. Gate on the held button. In update(), after line 224:
      if (!ch.surfActive) { this._emerge = 0; this._wasSurf = false;
      this.mesh.isVisible = false; this.sync(); return; }
      Release hides the worm the same frame and resets emergence, so the
      next press replays the full rise at rate 2.0. The decay branch and
      the 1.62 s tail go away. _upload line 145 becomes
      this.mesh.isVisible = this.controller.surfActive && this._emerge > 0.015;
      Threshold 0.015 stays. At rate 2.0 the mesh appears about 8 ms after
      the press, still sunk about 4.6 m by the emergence wave, then rises.
   c. _writeSpine ground fallback, replacing the if at line 189:
      const gyRaw = this.terrain.heightAt(x, z);
      const groundY = Number.isFinite(gyRaw) ? gyRaw : hist[0][1] - 0.55;
      then run lines 190-196 unconditionally. hist[0][1] is head height,
      ground plus 0.55 from _headTarget, so the fallback reconstructs the
      head ground plane and the sink always applies.
   d. _upload bad path at line 138: clear history before reseeding and hide
      for that frame.
      if (bad >= 0) { this._history.length = 0; this.seedSpine();
      this.mesh.isVisible = false; warn once; return false; }
      Next frame reseeds history from the head target at lines 240-242 and
      the worm recovers while the button stays held.
   e. warmUp lines 291-301: wrap the awaits in try/finally, with
      this._emerge = 0 and this.mesh.isVisible = false in the finally.

5. src/shaders/lib/worm.wgsl:15, NaN proof axis guard:
   if (!(l > 1e-7)) { return fallback; }
   NaN length fails the greater-than test and takes the fallback. Zero and
   tiny lengths behave as today.

6. src/character/cloth.js:
   a. Line 402: if (!Number.isFinite(dt) || dt <= 0) return;
      Line 409: this._t += Math.min(dt, 1 / 30);
   b. solveLink line 598: if (!(d >= 1e-7)) return; so NaN links skip.
   c. End of _step, after _collide: scan pos once. On any non-finite value,
      copy target into pos and prev for the whole panel. Panel sizes are
      small, the scan is cheap, and the scarf reseeds onto the skeleton
      instead of freezing as a rigid strip.
   d. Ground clamp line 580: const gRaw = this.terrain.heightAt(...);
      const g = Number.isFinite(gRaw) ? gRaw + 0.012 : pos[o + 1];

7. src/game/spice.js:44-45, guard position in _place the same way update
   guards it at line 56. Cosmetic, include only if the diff stays small.

## Top risk

The release reset in change 4b removes the dive-away animation. The worm
vanishes the frame the button comes up, mid-rise included. That matches
Anthony order literally, and it may read as a pop in motion. Mitigation
inside the same commit if the pop shows on screen: keep _emerge decay for
the sink, hold visibility while _emerge > 0.35, and accept about 0.4 s of
sinking tail. Decide from the screenshot test, one value change either way.
Second risk: controller and camera recovery resets can mask a real upstream
bug by silently snapping state. Keep a console.warn in each recovery path,
once per session, so the poison source stays visible in logs.

## Test

Console injection plus player POV screenshots, in order:

1. Spawn, no input, 5 s. Screenshot: no worm, no slab, no shadow blob.
   Check mesh.isVisible false and _emerge 0 in console.
2. Hold right-click 3 s. Screenshots at 0.2 s, 1 s, 3 s: head rises ahead,
   body follows, camera clear of the tube. Release. Screenshot on the
   release frame and 0.5 s later: worm gone both frames.
3. Inject dt faults: call character.update(NaN, rig), rig.update(NaN, ...),
   worm.update(NaN, camPos), cloth update with Infinity. Then run 2 s of
   normal frames. Pass: position, facing, surf, lean, camera pivot, and
   cloth pos all finite, worm hidden with button up, scarf moving.
4. Poison history: push [NaN, 0, 0] into worm._history while holding surf.
   Pass: one hidden frame, warning logged once, worm back within 0.5 s,
   _scanFinite returns -1 after recovery.
5. Stub terrain.heightAt to return NaN for one second while holding surf.
   Pass: worm stays sunk per emergence, zero stations at head height,
   texture scan clean.
6. Teleport: set character position 500 m away while holding surf. Pass:
   worm hidden that frame, reappears aligned to facing, no stale tube
   across the map.
7. Shadow and prepass check: button up, worm hidden, look at the sand where
   the spine last sat. Pass: no worm-shaped shadow and no depth artifact
   in the prepass driven effects. This settles item 22.
8. Freeze time toggle on and off during surf. Pass: worm state holds,
   release during freeze still hides it on the next live frame.
