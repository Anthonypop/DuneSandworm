// -----------------------------------------------------------------------------
// snowWake: the shape of the sand trench walls behind the worm. The include
// name stays from the Snow Flow engine, so the registry needs no change.
//
// Shared by the beauty pass, the depth pass and the fragment erosion. Three
// copies of a surface definition will eventually disagree, and the symptom is
// a shadow that is not quite the shape of the thing casting it.
//
// The wake is a swept surface. Its spine is the path the worm has taken,
// resampled every 0.55 m into a small data texture. Its cross-section is a
// heaped sand wall, integrated here from a turning tangent rather than
// authored as a spline, so a single `curl` parameter takes it continuously
// from a low berm to a steep wall whose crest leans inward.
//
// Spine texture layout, one column per sample, column 0 = the bow:
//
//   row 0   (x, y, z, distance behind the bow, metres)
//   row 1   (rightX, rightZ, amplitude left, amplitude right)
//   row 2   (curl left, curl right, age 0..1, unused)
//
// Amplitude and curl are resolved per side on the CPU, because which side of
// the worm is the *outside* of the turn is a question about the carve. The
// answer is one number that both sides need.
// -----------------------------------------------------------------------------

/// Steps in the cross-section integral. Twenty is well past the point where the
/// midpoint rule stops mattering on a curve this smooth, and the cost is a
/// rounding error against the vertex count.
const WAKE_STEPS: i32 = 20;

/// Normalises the integral so the crest lands near 1.0, which lets amplitude
/// be one number in metres rather than a per-curl table. It is not exact
/// across the curl range on purpose: a mild bank comes out lower and wider
/// than a steep wall, which is what a mild bank does.
const WAKE_NORM: f32 = 3.35;

/// The section runs wide, the way heaped sand does.
///
/// A sand wall stands near its angle of repose, so its base spreads well past
/// its height. At full amplitude the crest sits about 1.8 amplitudes out from
/// the wall base: a broad berm the worm has shouldered aside.
const WAKE_LATERAL: f32 = 0.95;

/// Cross-section of a trench wall, in (lateral, up), unit height.
///
/// The curve is defined by its *tangent angle* rather than by its position:
/// the tangent sweeps from just below horizontal at the base, up the face to
/// near vertical, then leans inward at the crest. Sand holds only a slight
/// lean before it slumps, so the sweep stops far short of a breaking wave.
///
/// At the hardest carve, `curl` near 0.6, the sweep reaches about 153 degrees
/// and the crest leans back over its own face. Running straight, `curl` near
/// 0.18, the wall tops out near vertical and reads as a heaped berm.
///
/// The 1.65 exponent puts most of the arc length into the face and compresses
/// the lean into the last fifth. A linear sweep gives a circle, which reads
/// as a rolled tube rather than heaped sand.
fn wakeSection(q: f32, curl: f32) -> vec2f {
    let th0 = -0.24;                     // base flares outward and slightly down
    let th1 = 1.35 + curl * 2.20;        // 88 deg (heap) .. 153 deg (hard carve)
    var p = vec2f(0.0, 0.0);
    let dt = q / f32(WAKE_STEPS);
    for (var i = 0; i < WAKE_STEPS; i++) {
        let t = (f32(i) + 0.5) * dt;
        let th = th0 + (th1 - th0) * pow(t, 1.65);
        // The section thins as it climbs, so the crest is fine and the base broad.
        p += vec2f(cos(th), sin(th)) * (1.0 - 0.40 * t) * dt;
    }
    return vec2f(p.x * WAKE_LATERAL, p.y) * WAKE_NORM;
}

/// Per-side scalars at spine parameter `u`, interpolated with a smoothstep
/// weight rather than linearly.
///
/// The samples are 0.55 m apart and the amplitude envelope changes by a few
/// percent between them. A linear blend turns that into a C0 kink, invisible
/// in the silhouette and plainly visible as banding once a normal is
/// differenced out of it. Smoothstep costs one multiply and makes the field C1.
///
/// Returns (amplitude m, curl, distance behind bow m, age 0..1).
fn wakeScalars(tex: texture_2d<f32>, count: f32, u: f32, side: f32) -> vec4f {
    let n = max(count, 2.0);
    let f = clamp(u, 0.0, 1.0) * (n - 1.0);
    let i1 = i32(floor(f));
    let i2 = min(i1 + 1, i32(n) - 1);
    let s = smoothstep(0.0, 1.0, f - f32(i1));

    let b1 = textureLoad(tex, vec2i(i1, 1), 0);
    let b2 = textureLoad(tex, vec2i(i2, 1), 0);
    let c1 = textureLoad(tex, vec2i(i1, 2), 0);
    let c2 = textureLoad(tex, vec2i(i2, 2), 0);
    let d1 = textureLoad(tex, vec2i(i1, 0), 0).w;
    let d2 = textureLoad(tex, vec2i(i2, 0), 0).w;

    let left = side < 0.0;
    let amp = select(mix(b1.w, b2.w, s), mix(b1.z, b2.z, s), left);
    let curl = select(mix(c1.y, c2.y, s), mix(c1.x, c2.x, s), left);
    return vec4f(amp, curl, mix(d1, d2, s), mix(c1.z, c2.z, s));
}

/// Spine position at `u`, Catmull-Rom through the samples.
///
/// Linear would be geometrically fine at this sample pitch, but the surface
/// normal is differenced out of this. A piecewise-linear spine gives a
/// piecewise constant tangent, which bands the crest highlight at exactly the
/// sample pitch.
fn wakeSpine(tex: texture_2d<f32>, count: f32, u: f32) -> vec3f {
    let n = max(count, 2.0);
    let f = clamp(u, 0.0, 1.0) * (n - 1.0);
    let i1 = i32(floor(f));
    let fr = f - f32(i1);
    let last = i32(n) - 1;

    let p0 = textureLoad(tex, vec2i(max(i1 - 1, 0), 0), 0).xyz;
    let p1 = textureLoad(tex, vec2i(i1, 0), 0).xyz;
    let p2 = textureLoad(tex, vec2i(min(i1 + 1, last), 0), 0).xyz;
    let p3 = textureLoad(tex, vec2i(min(i1 + 2, last), 0), 0).xyz;

    let t2 = fr * fr;
    let t3 = t2 * fr;
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * fr
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
    );
}

/// Avalanche lane field, shared by the geometry carve, the erosion tongues
/// and the fragment streak shading. Fast along the spine, slow up the
/// face, so lanes run crest to foot. Returns roughly -0.7..0.7.
fn wakeChannel(alongDist: f32, q: f32, side: f32) -> f32 {
    return noise2(vec2f(alongDist * 2.6 + side * 41.3, q * 0.35 + 3.1));
}

/// The wake surface. `u` runs 0 (bow) to 1 (tail), `q` runs 0 (base, against
/// the trench) to 1 (crest), `side` is -1 or +1.
fn wakePoint(tex: texture_2d<f32>, count: f32, u: f32, q: f32, side: f32, t: f32) -> vec3f {
    let sc = wakeScalars(tex, count, u, side);
    let pos = wakeSpine(tex, count, u);

    let i1 = i32(clamp(u, 0.0, 1.0) * (max(count, 2.0) - 1.0));
    let rgt2 = normalize(textureLoad(tex, vec2i(i1, 1), 0).xy);
    let rgt = vec3f(rgt2.x, 0.0, rgt2.y);
    let fwd = vec3f(-rgt2.y, 0.0, rgt2.x);

    let sec = wakeSection(q, sc.y);

    // The two walls start a body width apart at the bow and spread behind it,
    // which makes the pair read as sand splitting around the worm, clear of
    // two unrelated banks.
    // The base has to clear the berm the trench brush throws beside the body,
    // or the wall grows out of the inside of its own trench and its lower
    // third stays buried.
    let l0 = 1.25 + 0.95 * smoothstep(1.0, 7.0, sc.z);

    // Thrown sand is not a ruled surface. A lump field displaced along the
    // section's own normal breaks the sweep up into gathered mass. Applied
    // here, the vertex normal picks it up for free, and so does the shadow
    // the wake casts.
    //
    // Three octaves at incommensurate frequencies, varying up the face as well
    // as along the spine. A single octave keyed only on distance puts one bump
    // per noise cell in a dead straight line at the same height all the way
    // down the wake, and the wall comes out looking like a caterpillar. The
    // frequencies run low, so lumps are big clods of sand. Weighted toward the
    // crest, because the base is held by the ground and the top gathers free.
    let thq = -0.24 + (1.59 + sc.y * 2.20) * pow(q, 1.65);
    let secN = vec2f(-sin(thq), cos(thq));
    // Unit scale, like `sec`: both are taken into metres by the same amplitude.
    // Drifting slowly, for the same reason the erosion does. A static lump
    // field on a moving wall reads as a painted-on texture.
    var lump = (noise2(vec2f(sc.z * 0.55 + q * 0.9 + side * 17.3, q * 1.7 + 5.1 + t * 0.12)) * 0.55
              + noise2(vec2f(sc.z * 1.60 - q * 1.7 + side * 31.7 - t * 0.18, q * 4.3 + 2.7)) * 0.30
              + noise2(vec2f(sc.z * 4.20 + side * 5.3, q * 9.1 + t * 0.35)) * 0.15)
             * 0.11 * smoothstep(0.12, 0.72, q);

    // Collapse, in the geometry, so the shadow and the prepass slump with
    // the beauty pass. Age runs 0 at the bow to 1 at retirement.
    let age = sc.w;
    let age2 = age * age;

    // Avalanche channels. Sand runs down a steep face in lanes, so the
    // channel field varies fast along the spine and slowly up the face,
    // which stretches every lane from crest to foot. Lanes carve inward,
    // deepen with age, and peak mid-face where the flow gathers speed.
    // The fragment shader samples the same lane field for its streak
    // shading, so colour and shape agree lane for lane.
    let chan = wakeChannel(sc.z, q, side);
    let bell = 4.0 * q * (1.0 - q);
    lump -= smoothstep(0.10, 0.70, chan) * 0.055 * (0.30 + 0.70 * age) * bell;

    // Crest scallops. The lip sags in bays between firmer knobs, and the
    // bays deepen as the wall ages, so an old crest reads chewed while a
    // fresh crest stays keen.
    let scallop = max(noise2(vec2f(sc.z * 0.85 + side * 23.7, 7.7)), 0.0);
    let sag = smoothstep(0.72, 1.0, q) * scallop * 0.10 * (0.35 + 0.65 * age);

    // Slump spread. A collapsing wall trades height for width at its angle
    // of repose: the section widens with age squared, slowly at first,
    // then fast. The crest squash works the other half of the trade, and
    // it bites hardest at the top where the mass gives way first.
    let spread = 1.0 + age2 * 0.42;
    let squash = 1.0 - 0.20 * age * sqrt(age) * q;

    let lat = l0 + (sec.x * spread + secN.x * WAKE_LATERAL * lump) * sc.x;

    // Thrown sand lags the body that threw it, so the crest trails backward
    // along the spine. Shear rather than offset: the surface stays connected.
    // Age adds a backward creep at the crest, the lip sliding toward the
    // trench it came out of as the wall lets go.
    let along = -q * q * (0.22 + 0.30 * age2) * sc.x;

    // Sunk, because the base has to meet a trench floor and a berm crest that
    // the spine's recorded ground height knows nothing about.
    return pos
        + rgt * (side * lat)
        + vec3f(0.0, (sec.y * squash - sag + secN.y * lump) * sc.x - 0.35, 0.0)
        + fwd * along;
}

/// True where the wall has crumbled away and there is no surface left to draw.
///
/// Two jobs, and only two:
///
///   1. Soften the very top edge, so the crest is no clean cut. A narrow band,
///      the top eighth of the section, and lightly.
///   2. Dissolve the whole wall at the end of its life, so it crumbles into
///      the trench. Shrinking back into the ground or popping out both read
///      as errors.
///
/// Tearing the top *half* of the wall into chunks stays out. It reads well in
/// a still frame and as a mesh with holes in it in motion. Breakup belongs
/// to the plume: sand leaving a crest is airborne, and airborne sand is
/// particles, with no bites taken out of geometry.
///
/// Called identically from the depth pass, or the wake would cast the shadow of
/// a surface it is not drawing.
fn wakeEroded(alongDist: f32, q: f32, age01: f32, t: f32) -> bool {
    var brk = smoothstep(0.88, 1.08, q) * mix(0.22, 0.55, age01)
            + smoothstep(0.78, 1.0, age01) * 0.95;
    // Late in life the wall opens first along its avalanche lanes, upper
    // face only, so the breakup reads as tongues of sand letting go and
    // sliding. Mid-face holes stay out, per the rule above. The lane field
    // carries no side here, so both walls share lane positions at a given
    // distance; at breakup age the eye reads tongues, and the shared phase
    // passes unnoticed behind the worm.
    let lane = wakeChannel(alongDist, q, 1.0);
    brk += smoothstep(0.15, 0.70, lane)
         * smoothstep(0.55, 0.95, age01)
         * smoothstep(0.55, 0.95, q) * 0.38;
    if (brk <= 0.001) { return false; }
    // Cells run large, so holes tear out as clods of sand. Coarser still in
    // `q` and the noise turns one-dimensional: the holes come out as a row of
    // vertical slots, a comb with no breakup in it.
    // 0.72 rather than 0.5 because gradient noise only reaches about +/-0.7,
    // and a threshold that never sees the ends of the range erodes evenly
    // instead of tearing.
    //
    // Both octaves are sheared off the axes. Gradient noise has its cell walls
    // aligned to its input, so sampling it on (distance, section) directly
    // tears the crest into little axis-aligned rectangles, legible as a grid
    // the moment the wall is more than a few metres long.
    //
    // Both drift with time, in opposite directions, and slowly. Sand crumbles
    // at a stately pace next to powder.
    //
    // A crest torn by a field that is a pure function of position is a crest
    // full of chunks permanently about to fall off. The eye reads that as a
    // still image pasted onto a moving object. Counter-drifting the two
    // octaves makes their sum boil rather than scroll: holes open, close and
    // migrate, so the crest keeps coming apart.
    let p = vec2f(alongDist, q);
    let a = noise2(vec2f(
        p.x * 3.4 + p.y * 3.1 + t * 0.35,
        p.y * 9.0 - p.x * 1.1 - t * 0.25
    )) * 0.72 + 0.5;
    let b = noise2(vec2f(
        p.x * 9.0 - p.y * 9.0 + 31.7 - t * 1.2,
        p.y * 20.0 + p.x * 3.5 + t * 0.9
    )) * 0.72 + 0.5;
    return (a * 0.58 + b * 0.42) < brk;
}
