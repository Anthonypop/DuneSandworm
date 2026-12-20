// -----------------------------------------------------------------------------
// snowRidge: the far desert horizon. Broad dune seas and flat top mesa
// ranges, low and wide, so the play field reads as one erg inside a much
// larger desert.
//
// The constraint is that the range must never read as flat, and that is what
// rules out the two cheap answers. A silhouette cut out of the sky reads as a
// sticker. A band
// of noise shaded by its own azimuth gradient reads as corrugated cardboard,
// because a ridge's *form* comes from slopes facing toward and away from the sun,
// and a one-dimensional profile has no such thing.
//
// So this raymarches an actual two-dimensional heightfield, on the skybox, in
// world space. It costs nothing in geometry, it is behind everything by
// construction, and because the field is real:
//
//   * ridges occlude other ridges, so the range has depth rather than a single
//     outline;
//   * the normal is analytic, so faces light and shade correctly against the low
//     sun;
//   * a short second march toward the sun gives the range its own cast shadows,
//     which is most of what makes a mountain read as a solid rather than a
//     gradient;
//   * extinction is integrated per pixel over the true distance, so nearer
//     massifs sit in front of hazier ones without any hand-placed layers.
//
// It is confined to a narrow band of view directions around the horizon and
// early-outs above the tallest possible peak, so it touches a few per cent of the
// frame.
//
// Distances are in metres. The range sits from 9 km to 45 km, well beyond the
// 870 m clipmap, so nothing here can ever intersect the terrain.
// -----------------------------------------------------------------------------

/// Tallest a peak can be, metres. The march early-out depends on this being a
/// true bound. The shaped field tops out near 0.51 of amp: raw peaks stay
/// under 0.93, the broad shaping and terracing keep that under 0.92, and the
/// desert height scale of 0.55 brings the ceiling to about 0.51. The 0.56
/// factor holds a safety margin over that bound.
fn ridgeCeiling(amp: f32) -> f32 {
    return amp * 0.56;
}

/// Height of the range at a world XZ, in metres, with its analytic gradient.
/// Returns vec3f(height, dH/dx, dH/dz).
///
/// Three layers, and the first one is the one that stops this reading as a wall:
/// a slow massif field decides *where there is a range at all*, so the horizon
/// gets massifs and gaps and long low saddles instead of an unbroken row of
/// triangles.
fn ridgeField(p: vec2f, amp: f32) -> vec3f {
    // Kilometres. The whole range is authored at this scale.
    let q = p * 0.001;
    let kq = 0.001;

    // ---- the bowl ----------------------------------------------------------
    // The range is excluded from a seven-kilometre disc centred on the world
    // origin, and the player is confined to a 620 m play radius inside it, so
    // the field is guaranteed to be empty everywhere the march begins.
    //
    // This is not decoration, it is what makes the march correct. Without it a
    // massif can start closer than the near plane, the ray begins *inside* the
    // rock, and every such ray gets clamped to the same distance, which draws
    // the near faces of those massifs as flat-topped vertical slabs at exactly
    // the near plane. They looked like buildings on the horizon.
    let rad = length(p);
    let bt = clamp((rad - 7000.0) / 6000.0, 0.0, 1.0);
    let bowl = bt * bt * (3.0 - 2.0 * bt);
    if (bowl <= 0.0) { return vec3f(0.0); }
    let dbowl = select(
        vec2f(0.0),
        (p / max(rad, 1.0)) * (6.0 * bt * (1.0 - bt) / 6000.0),
        bt > 0.0 && bt < 1.0
    );

    // ---- where there is a range at all ------------------------------------
    let massif = fbmd(q * 0.10 + vec2f(11.3, 4.7), 2, 2.13, 0.52);
    let mk = 0.10 * kq;
    // Wider gaps than a mountain range gets. Desert horizons open up: long
    // flat corridors between dune seas and mesa groups.
    let t = clamp((massif.x + 0.22) / 0.75, 0.0, 1.0);
    let env = t * t * (3.0 - 2.0 * t);
    // d(smoothstep)/dx = 6t(1-t)/width, chained through the massif slope.
    let denv = select(
        vec2f(0.0),
        massif.yz * mk * (6.0 * t * (1.0 - t) / 0.75),
        t > 0.0 && t < 1.0
    );

    // ---- domain warp -------------------------------------------------------
    // The single largest difference between "ridged noise" and "mountains".
    //
    // An unwarped ridged field runs its crests in straight, roughly parallel
    // lines, because the lattice underneath it does, and the eye reads that as
    // procedural immediately, however many octaves are stacked on top. Displacing
    // the lookup by a slower noise makes every ridgeline curve, fork and run out
    // into a spur, which is what real ranges do.
    //
    // The height gradient below ignores this warp's Jacobian, so the normals are
    // rotated slightly against the true surface. On a matte 10-45 km away that is
    // not resolvable, and carrying the chain rule through two extra fields would
    // cost more than the shading error is worth.
    let w1 = noised(q * 0.26 + vec2f(2.7, 8.1));
    let w2 = noised(q * 0.26 + vec2f(19.4, 3.6));
    let qw = q + vec2f(w1.x, w2.x) * 1.35;

    // ---- the peaks ---------------------------------------------------------
    // Broad wavelengths, close to double the old mountain scale. Far dune
    // seas and mesa groups spread wide and low. Four octaves keep a crest
    // line on every form, and a crest line is what gives the horizon scale.
    let r = ridgedd(qw * 0.16, 4, 2.09, 0.50);
    let rk = 0.16 * kq;
    // A second, finer set at a different phase. One ridged stack alone gives
    // every peak the same profile. Two at incommensurate scales vary it.
    let s = ridgedd(qw * 0.52 + vec2f(31.0, 17.0), 3, 2.11, 0.50);
    let sk = 0.52 * kq;

    let raw = r.x * 0.78 + s.x * 0.22;
    let draw = r.yz * (0.78 * rk) + s.yz * (0.22 * sk);

    // Broad shaping. Sand crests and mesa tops carry wide shoulders, so the
    // curve stays close to linear with a lift near the top that steepens
    // the last stretch into the crest line. Two terrace blends then flatten
    // height bands, six coarse benches with eighteen fine strata over them,
    // which reads as mesa layering at this distance.
    //
    // The gradient carries each terrace derivative as a scale factor. A
    // bench flattens its normal toward the sky and a riser steepens away
    // from it, so the bands shade as alternating light and dark strata.
    // Silhouette terracing with a smooth gradient leaves the bands
    // invisible on the face itself. The factors stay bounded: coarse
    // benches scale slope by 0.62 to 2.04, fine strata by 0.86 to 1.27,
    // so normals gain banding and keep their large scale direction.
    let shaped = raw * (0.55 + 0.45 * raw);
    let dshaped = 0.55 + 0.90 * raw;

    let band = shaped * 6.0;
    let bandT = clamp((fract(band) - 0.30) / 0.40, 0.0, 1.0);
    let terraced = (floor(band) + smoothstep(0.30, 0.70, fract(band))) / 6.0;
    let coarse = mix(shaped, terraced, 0.38);
    let coarseSlope = mix(1.0, 6.0 * bandT * (1.0 - bandT) / 0.40, 0.38);

    let fineBand = coarse * 18.0;
    let fineT = clamp((fract(fineBand) - 0.35) / 0.30, 0.0, 1.0);
    let fineTerraced = (floor(fineBand)
        + smoothstep(0.35, 0.65, fract(fineBand))) / 18.0;
    let peaks = mix(coarse, fineTerraced, 0.14);
    let fineSlope = mix(1.0, 6.0 * fineT * (1.0 - fineT) / 0.30, 0.14);

    let dpeaks = draw * (dshaped * coarseSlope * fineSlope);

    // A *small* floor under the envelope: low foothills in the gaps between
    // massifs rather than absolute nothing, which reads as a cut-out.
    //
    // Small is the operative word. At 0.22 this was a continuous four-hundred
    // metre barrier at the near edge of the range, and since every ray at the
    // horizon meets it immediately, the result was a flat-topped vertical wall
    // wrapped right around the field. The gaps have to genuinely open, or rays
    // can never reach the massifs behind them and the range has no depth at all.
    // Desert height scale 0.55. With the default amp the tallest far forms
    // stand near 1 km and typical crests sit far lower, so the horizon stays
    // a low desert rim around the erg.
    let e = 0.03 + 0.97 * env;
    let h = peaks * e * 0.55;
    let dh = (dpeaks * e + peaks * denv * 0.97) * 0.55;
    return vec3f(
        h * bowl * amp,
        (dh * bowl + h * dbowl) * amp
    );
}

/// Earth curvature drop at a horizontal distance, metres. Small at these
/// ranges, 50 m at 25 km. It sinks the farthest massifs below the horizon
/// and lets the near ones stand in front of them.
fn ridgeDrop(d: f32) -> f32 {
    return d * d / 12742000.0;
}

struct RidgeHit {
    hit: bool,
    dist: f32,     // horizontal metres to the hit
    height: f32,   // world Y of the surface there
    normal: vec3f,
    pos: vec2f,    // world XZ of the hit
};

/// March the range along a view ray.
///
/// Steps grow geometrically, which is the right distribution for a field whose
/// features subtend a roughly constant angle: a fixed step wastes most of its
/// samples in the far half where a kilometre is a pixel.
fn ridgeMarch(camPos: vec3f, dir: vec3f, amp: f32) -> RidgeHit {
    var out: RidgeHit;
    out.hit = false;
    out.dist = 0.0;
    out.height = 0.0;
    out.normal = vec3f(0.0, 1.0, 0.0);
    out.pos = vec2f(0.0);

    let hl = length(dir.xz);
    if (hl < 1e-4) { return out; }

    let step = dir.xz / hl;
    let slope = dir.y / hl;          // metres of rise per metre of ground

    // Where the range starts.
    //
    // Set by how large a massif should read: the tallest far form stands near
    // 1 km at the default amp, and at 9 km that subtends about 6 degrees, a
    // low desert rim across the frame. Closer in, the same form fills the sky.
    const D_NEAR: f32 = 5500.0;
    const D_FAR: f32 = 45000.0;
    const STEPS: i32 = 18;

    // A ray already above the tallest possible peak and still climbing can never
    // hit. This is the branch the sky above the range takes, and it is why the
    // whole effect costs a few per cent of the frame.
    let ceiling = ridgeCeiling(amp);
    if (camPos.y + slope * D_NEAR > ceiling && slope >= 0.0) { return out; }

    let growth = pow(D_FAR / D_NEAR, 1.0 / f32(STEPS));

    // Prime the crossing state from a real sample rather than a constant.
    //
    // A ray at the horizon meets the near face of a massif on the *first* step,
    // and with `prevGap` initialised to a made-up 1.0 the interpolation below
    // returned a distance somewhere between the near plane and nothing in
    // particular. It showed up as vertical striping down the whole range, which
    // looks like a shading bug and is arithmetic.
    var prevD = D_NEAR;
    var prevGap = camPos.y + slope * D_NEAR
                - (ridgeField(camPos.xz + step * D_NEAR, amp).x - ridgeDrop(D_NEAR));

    if (prevGap < 0.0) {
        // Started inside the near face. That is a legitimate hit, at D_NEAR.
        out.dist = D_NEAR;
        out.pos = camPos.xz + step * D_NEAR;
        let f = ridgeField(out.pos, amp);
        out.height = f.x - ridgeDrop(D_NEAR);
        out.normal = normalize(vec3f(-f.y, 1.0, -f.z));
        out.hit = true;
        return out;
    }

    var d = D_NEAR * growth;

    for (var i = 1; i < STEPS; i++) {
        let p = camPos.xz + step * d;
        let h = ridgeField(p, amp).x - ridgeDrop(d);
        let rayY = camPos.y + slope * d;
        let gap = rayY - h;

        if (gap < 0.0) {
            // Interpolate the crossing rather than accepting the step. At 12%
            // growth a step is hundreds of metres wide out here, and taking its
            // far end would quantise every silhouette into visible terraces.
            var t = 0.5;
            if (prevGap - gap > 1e-5) { t = prevGap / (prevGap - gap); }
            out.dist = mix(prevD, d, clamp(t, 0.0, 1.0));
            out.pos = camPos.xz + step * out.dist;

            let f = ridgeField(out.pos, amp);
            out.height = f.x - ridgeDrop(out.dist);
            out.normal = normalize(vec3f(-f.y, 1.0, -f.z));
            out.hit = true;
            return out;
        }

        // Climbed clear of the tallest possible peak: nothing ahead can be hit.
        // This is what stops rays that pass over the range from paying for the
        // whole march.
        if (rayY > ceiling && slope > 0.0) { return out; }

        prevGap = gap;
        prevD = d;
        d *= growth;
    }

    return out;
}

/// Fraction of the sun reaching a point on the range, 0 or 1, marched along the
/// sun direction.
///
/// Four steps and a hard result. A soft edge would cost four times the samples to
/// describe a penumbra that, at twenty kilometres, is a fraction of a pixel, and
/// what this term is actually for is the large-scale read of which flank of a
/// massif is in the shade of the one in front of it.
fn ridgeShadow(pos: vec2f, height: f32, sunDir: vec3f, amp: f32) -> f32 {
    let hl = length(sunDir.xz);
    if (hl < 1e-3 || sunDir.y <= 0.0) { return 1.0; }

    let step = sunDir.xz / hl;
    let slope = sunDir.y / hl;

    // Broader forms cast longer shade, so the first step reaches further.
    var d = 550.0;
    for (var i = 0; i < 4; i++) {
        let h = ridgeField(pos + step * d, amp).x;
        if (h > height + slope * d) { return 0.0; }
        d *= 2.6;
    }
    return 1.0;
}
