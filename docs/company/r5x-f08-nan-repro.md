# F8 repro: dt=0 NaN in the controller

Date: 2026-12-20. Method: Node script using the controller formulas copied
verbatim. No source files were changed for this repro. This note is the only
file written.

## Verdict

Reproduced. One `dt=0` frame from spawn state makes `acceleration`,
`latAcc`, `leanWant`, `lean`, `carve` and `carveLoad01` all NaN. Three
later frames at `dt=1/60` with finite inputs keep `lean`, `carve` and
`carveLoad01` NaN. The poison is permanent for the life of the state.

## Where it comes from

- Trigger: `src/main.js:322-323` passes `gameDt = started ? dt : 0` into
  `character.update(gameDt, rig)`, so every title frame runs the controller
  with `dt=0`. `src/main.js:338` later feeds `character.lean` into
  `rig.update` with real dt.
- `src/character/controller.js:165`: `const h = Math.min(dt, 1 / 30)`, so
  `h` is 0 on a title frame. Every h-scaled term in `_surfStep` is then a
  no-op, so velocity still equals `prevVelocity` at bookkeeping time.
- `src/character/controller.js:210-211` divide by `h` with no guard:
  `acceleration.x = (0 - 0) / 0`, which is NaN. Same for z. This is the
  birth point. The `velocity.y` line at 204 already has the guard shape:
  `h > 0 ? (this.position.y - prevY) / h : 0`.
- `controller.js:218` makes `latAcc` NaN. `controller.js:220-225` runs it
  through Babylon `Scalar.Clamp`, which is
  `Math.min(max, Math.max(min, value))` and passes NaN straight through, so
  `leanWant` is NaN.
- `controller.js:227-228` damp `lean` and `carve` toward that NaN target.
  `dampAsym` at `controller.js:501` delegates to `expDamp` in
  `src/core/camera.js:391-393`:
  `target + (cur - target) * Math.exp(-rate * dt)`. A NaN target gives a NaN
  result at every dt, including 0. `controller.js:229` then makes
  `carveLoad01` NaN, since NaN times `speedK` 0 is still NaN.
- NaN is absorbing in `expDamp`. Once `lean` is NaN, a finite target and a
  real dt still return NaN, which is why section B of the output never
  recovers.

## Script

Run with `node --input-type=module` and the script on stdin. Formulas are
copied from the files above. Spawn state matches the controller constructor:
velocity 0, facing 0, steer 0, surf 0, lean 0, carve 0.

```js
// F8 repro: dt=0 NaN chain, formulas copied from the controller.
// Sources:
//   src/character/controller.js  update() bookkeeping + dampAsym()
//   src/core/camera.js:391-393   expDamp()
//   Babylon Scalar.Clamp         Math.min(max, Math.max(min, value))

const Clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const expDamp = (cur, target, rate, dt) =>
    target + (cur - target) * Math.exp(-rate * dt);
function dampAsym(cur, target, attack, release, h) {
    const growing = Math.abs(target) > Math.abs(cur) ||
        (cur !== 0 && target !== 0 && Math.sign(cur) !== Math.sign(target));
    return expDamp(cur, target, growing ? attack : release, h);
}

const SURF_MAX = 26;

function freshState() {
    return {
        velocity: { x: 0, z: 0 }, prevVelocity: { x: 0, z: 0 },
        acceleration: { x: 0, z: 0 },
        facing: 0, steer: 0, surf: 0, speed: 0,
        lean: 0, carve: 0, carveLoad01: 0,
    };
}

// One controller bookkeeping pass. At h=0 every h-scaled term in
// _surfStep is a no-op, so velocity still equals prevVelocity here.
function step(s, dt, guarded = false) {
    const h = Math.min(dt, 1 / 30);
    s.prevVelocity = { ...s.velocity };
    s.surf = expDamp(s.surf, 1, 2.2, h);
    s.speed = Math.hypot(s.velocity.x, s.velocity.z);

    s.acceleration.x = guarded
        ? (h > 0 ? (s.velocity.x - s.prevVelocity.x) / h : 0)
        : (s.velocity.x - s.prevVelocity.x) / h;
    s.acceleration.z = guarded
        ? (h > 0 ? (s.velocity.z - s.prevVelocity.z) / h : 0)
        : (s.velocity.z - s.prevVelocity.z) / h;

    const rx = Math.cos(s.facing);
    const rz = -Math.sin(s.facing);
    const latAcc = s.acceleration.x * rx + s.acceleration.z * rz;
    const speedK = Clamp(s.speed / SURF_MAX, 0, 1);
    const leanWant = Clamp(
        (latAcc / 30) * 0.55 + s.steer * (0.2 + 0.8 * speedK) * 0.42,
        -1, 1
    ) * (0.35 + 0.65 * s.surf);
    s.lean = dampAsym(s.lean, leanWant, 7.5, 4.2, h);
    s.carve = dampAsym(s.carve, leanWant, 11, 5.5, h);
    s.carveLoad01 = Math.abs(s.carve) * speedK;
    return { h, latAcc, leanWant };
}

const fmt = (label, s, r) =>
    `${label} h=${r.h} acc=(${s.acceleration.x}, ${s.acceleration.z}) ` +
    `latAcc=${r.latAcc} leanWant=${r.leanWant} lean=${s.lean} ` +
    `carve=${s.carve} carveLoad01=${s.carveLoad01}`;

console.log("node " + process.version);
console.log("");
console.log("A. Title gate: one dt=0 frame from spawn state");
const a = freshState();
console.log(fmt("  frame 1 dt=0      ", a, step(a, 0)));
console.log("");
console.log("B. After the click: real dt, finite inputs, does it recover?");
for (let i = 1; i <= 3; i++) {
    console.log(fmt(`  frame ${i} dt=1/60   `, a, step(a, 1 / 60)));
}
console.log("");
console.log("C. Control: fresh state, dt=1/60 from the start");
const c = freshState();
console.log(fmt("  frame 1 dt=1/60   ", c, step(c, 1 / 60)));
console.log("");
console.log("D. Guarded division (h > 0 ? dv / h : 0), dt=0 then dt=1/60");
const d = freshState();
console.log(fmt("  frame 1 dt=0      ", d, step(d, 0, true)));
console.log(fmt("  frame 2 dt=1/60   ", d, step(d, 1 / 60, true)));
console.log("");
console.log("VERDICT A lean is NaN:", Number.isNaN(a.lean));
console.log("VERDICT B lean still NaN after 3 real frames:", Number.isNaN(a.lean));
console.log("VERDICT C control lean finite:", Number.isFinite(c.lean));
console.log("VERDICT D guarded lean finite:", Number.isFinite(d.lean));
```

## Output

Verbatim stdout from the run on 2026-12-20:

```text
node v24.22.1

A. Title gate: one dt=0 frame from spawn state
  frame 1 dt=0       h=0 acc=(NaN, NaN) latAcc=NaN leanWant=NaN lean=NaN carve=NaN carveLoad01=NaN

B. After the click: real dt, finite inputs, does it recover?
  frame 1 dt=1/60    h=0.016666666666666666 acc=(0, 0) latAcc=0 leanWant=0 lean=NaN carve=NaN carveLoad01=NaN
  frame 2 dt=1/60    h=0.016666666666666666 acc=(0, 0) latAcc=0 leanWant=0 lean=NaN carve=NaN carveLoad01=NaN
  frame 3 dt=1/60    h=0.016666666666666666 acc=(0, 0) latAcc=0 leanWant=0 lean=NaN carve=NaN carveLoad01=NaN

C. Control: fresh state, dt=1/60 from the start
  frame 1 dt=1/60    h=0.016666666666666666 acc=(0, 0) latAcc=0 leanWant=0 lean=0 carve=0 carveLoad01=0

D. Guarded division (h > 0 ? dv / h : 0), dt=0 then dt=1/60
  frame 1 dt=0       h=0 acc=(0, 0) latAcc=0 leanWant=0 lean=0 carve=0 carveLoad01=0
  frame 2 dt=1/60    h=0.016666666666666666 acc=(0, 0) latAcc=0 leanWant=0 lean=0 carve=0 carveLoad01=0

VERDICT A lean is NaN: true
VERDICT B lean still NaN after 3 real frames: true
VERDICT C control lean finite: true
VERDICT D guarded lean finite: true
```

## Reading the result

- Section A is the bug. A single title frame is enough. No input, no speed
  and no terrain are needed, because the numerator is 0 and the denominator
  is 0.
- Section B is the damage. Acceleration heals on the first real frame.
  Lean, carve and carveLoad01 stay NaN, because `expDamp` preserves a NaN
  current value. `carveLoad01` also stays NaN while speed is 0, since
  `Math.abs(NaN) * 0` is NaN.
- Section C is the control. The same formulas at `dt=1/60` from a fresh
  state stay finite, so dt=0 is the trigger.
- Section D shows the one line fix shape already used at
  `controller.js:204` for `velocity.y`: guard each acceleration axis with
  `h > 0 ? (v - prev) / h : 0`. With that guard, dt=0 leaves every field
  finite and the next real frame behaves normally.

## Scope and limits

- This repro copies the bookkeeping formulas into Node. It does not import
  the controller module, so it proves the arithmetic chain and leaves the
  full game integration to the existing audits, including
  `r5-11-movement.md` for the downstream camera chain.
- The spawn case has velocity equal to prevVelocity, giving `0 / 0`. A
  velocity change inside a dt=0 frame would give Infinity through the same
  unguarded division. That variant was not run here.
- No fix was applied. Read-only task, this note excepted.
