// -----------------------------------------------------------------------------
// snowShading: the BRDF, the warm sand bounce term, the grain glints and the
// shadow filter. The include name and every function name stay as they were,
// so all callers keep working. Only the colour behaviour changed.
//
// Dry desert sand is a warm, rough scatterer:
//
//   * light wraps a little past the terminator, so dune shadow edges stay soft;
//   * thin crest edges glow gold from behind, fed by bounce between grains;
//   * shadowed sand keeps a warm amber cast from ground bounce;
//   * individual quartz grains catch the sun as discrete sparkles, strongest
//     at grazing angles and still present under a high sun.
//
// The bounce term below carries most of the desert read. Disable it and the
// dunes go flat and grey in shadow.
// -----------------------------------------------------------------------------

// ---------------------------------------------------------------- microfacet

fn distributionGGX(NdotH: f32, roughness: f32) -> f32 {
    let a = roughness * roughness;
    let a2 = a * a;
    let d = NdotH * NdotH * (a2 - 1.0) + 1.0;
    return a2 / max(1e-7, PI * d * d);
}

fn visSmithGGXCorrelated(NdotV: f32, NdotL: f32, roughness: f32) -> f32 {
    let a = roughness * roughness;
    let a2 = a * a;
    let gv = NdotL * sqrt(NdotV * NdotV * (1.0 - a2) + a2);
    let gl = NdotV * sqrt(NdotL * NdotL * (1.0 - a2) + a2);
    return 0.5 / max(1e-7, gv + gl);
}

fn fresnelSchlick(u: f32, f0: vec3f) -> vec3f {
    // Clamped inside so a caller passing an unclamped dot cannot push the
    // fifth power negative. Multiplies beat pow() here, same curve.
    let x = clamp(1.0 - u, 0.0, 1.0);
    let x2 = x * x;
    let f = x2 * x2 * x;
    return f0 + (vec3f(1.0) - f0) * f;
}

fn fresnelSchlickRough(u: f32, f0: vec3f, roughness: f32) -> vec3f {
    let x = clamp(1.0 - u, 0.0, 1.0);
    let x2 = x * x;
    let f = x2 * x2 * x;
    return f0 + (max(vec3f(1.0 - roughness), f0) - f0) * f;
}

/// Fresnel sand rim, tinted. Returns a colour factor to multiply by light
/// colour and strength. Two gates shape it:
///
///   * grazing view, cubed, so the rim hugs silhouette edges: dune crests,
///     berm lips, trench walls seen edge on;
///   * backlit sun, so the rim fires looking toward the light through a thin
///     crest and stays quiet with the sun behind the camera, where a plain
///     fresnel rim would paint a pale halo on every dune.
///
/// Thin sand rims brightest. Deep sand keeps a faint rim so distant crest
/// lines still separate from the sky haze. Cheap: two dots, no pow.
fn sandFresnelRim(N: vec3f, V: vec3f, L: vec3f, thickness: f32) -> vec3f {
    let graze = clamp(1.0 - dot(N, V), 0.0, 1.0);
    let rim = graze * graze * graze;
    // dot(V, -L) is 1 looking straight into the sun, -1 with sun behind.
    let backlit = clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0);
    let gate = backlit * backlit;
    let thin = mix(1.0, 0.35, clamp(thickness, 0.0, 1.0));
    return vec3f(1.0, 0.62, 0.30) * rim * gate * thin;
}

// ---------------------------------------------------------------- subsurface

/// Wrapped diffuse. `w` = 0 is Lambert; sand wants 0.15-0.35, which softens
/// the terminator around a dune crest while keeping the slip face shaded.
///
/// Round 2 tuning adds a faint wide tail past the terminator. Grain bounce
/// carries a little light well into the shaded side, so the slip face falls
/// off in two stages: the main wrap, then a dim tail reaching to about
/// NdotL = -0.65. The tail is gated to the shaded side, so the lit face
/// keeps its exact round 1 brightness and no caller needs rebalancing.
/// The tail keys off a capped wrap, so wide-wrap callers (cloth at 0.65,
/// spell lights at 0.8) gain the same gentle tail as sand instead of a
/// flood. At w = 0 the tail vanishes and the result stays plain Lambert.
fn wrapDiffuse(NdotL: f32, w: f32) -> f32 {
    let denom = (1.0 + w) * (1.0 + w);
    let mainTerm = max(0.0, (NdotL + w) / denom);
    let tailT = clamp((NdotL + 0.65) / 1.65, 0.0, 1.0);
    // Gate closes by NdotL = 0.15, so the lit face keeps round 1 values.
    let shaded = clamp((0.15 - NdotL) / 0.5, 0.0, 1.0);
    let tail = 2.0 * min(w, 0.45) * tailT * tailT * shaded;
    return mainTerm + tail;
}

/// Back-scatter transmission: light that entered the surface, scattered, and
/// left toward the eye. Peaks looking into the light through a thin edge, which
/// is what lights up drift lips and the far walls of footprints.
///
/// `L` points from the surface *toward* the sun, which fixes the sign of the
/// transmission vector: it is `L + N*distortion`, and the lobe is measured
/// against its negation, the direction the scattered light continues in after
/// passing through. Building it from `-L` instead inverts the whole term, so it
/// peaks with the sun behind the camera and switches off looking into it, which
/// is the exact opposite of what translucency does. That reads as sand going
/// flat and dead in the one direction where it should be at its most alive.
fn backScatter(N: vec3f, L: vec3f, V: vec3f, distortion: f32, power: f32, thickness: f32) -> f32 {
    let H = normalize(L + N * distortion);
    let c = clamp(dot(V, -H), 0.0, 1.0);
    // Two lobes: the tight through-scatter core plus a wide faint halo at a
    // third of the power. The halo is the glow that spreads along a crest
    // line either side of the exact sun-through point, so a whole dune edge
    // lights up while riding toward the sun. One extra pow, still cheap.
    let core = pow(c, power);
    let halo = pow(c, power * 0.35) * 0.16;
    return (core + halo) * thickness;
}

/// Combined warm sand bounce response for one light. Name kept for callers.
/// Returns the RGB radiance contribution to add to the diffuse lobe.
fn snowSubsurface(
    N: vec3f,
    L: vec3f,
    V: vec3f,
    lightColor: vec3f,
    thickness: f32,   // 0 = thin edge, 1 = deep drift
    strength: f32,
    radius: f32
) -> vec3f {
    let thick = clamp(thickness, 0.0, 1.0);

    // Longer paths through sand filter out the short wavelengths first, so
    // deep bounce comes back amber and spice orange. This warm cast is what
    // keeps dune shadows golden.
    let shallowTint = vec3f(1.0, 0.78, 0.50);
    let deepTint = vec3f(0.92, 0.42, 0.14);
    let tint = mix(shallowTint, deepTint, clamp(thick * radius, 0.0, 1.0));

    // Lobe width and amplitude both key off thickness, and both run the
    // opposite way to how they read at first glance: a *thin* edge, a dune
    // crest, a berm lip, the far wall of the worm trench, transmits brightly
    // and over a wide range of angles, because the path through it is short
    // from almost anywhere. Deep sand transmits little, and only close to
    // straight-through, because anything else is a longer path than the light
    // survives. Having deep sand carry the broader lobe lights the whole open
    // field evenly and reads as haze rather than as translucency.
    // Radius enters through sqrt, so the settings slider (0.1 to 3) widens
    // the lobe gently at the top end instead of bending the transmission
    // vector hard enough to smear the glow off the crest. Radius 1, the
    // shipped default, gives the exact round 1 distortion.
    let back = backScatter(
        N, L, V, 0.28 * sqrt(max(radius, 0.01)),
        mix(3.0, 9.0, thick),
        mix(1.0, 0.30, thick)
    );

    // Warm terminator band. Where the sun grazes the surface, light travels
    // the longest path through the grain layer and comes back amber, so the
    // band just past the terminator glows even with the sun off to the side.
    // A cheap tent around NdotL = -0.05 stands in for the gaussian.
    let NdotL = dot(N, L);
    let bandT = clamp(1.0 - abs(NdotL + 0.05) / 0.45, 0.0, 1.0);
    let band = bandT * bandT * mix(0.16, 0.05, thick);

    // Fresnel rim on backlit crests, folded in here so every existing caller
    // (terrain, wake, sky sand, spell lights) gains it with zero edits.
    let rim = sandFresnelRim(N, V, L, thick) * 0.30;

    // Sand bounce runs weaker than the old snow scatter, hence the 0.7 on
    // the back-scatter core. Band and rim carry their own small weights.
    return lightColor * (tint * (back * 0.7 + band) + rim) * strength;
}

// -------------------------------------------------------------------- glints

/// One octave of discrete sand grain sparkle.
///
/// Each cell owns a single jittered facet. The disc falloff makes the glint
/// round instead of square, and because both the position and the orientation
/// hash purely off the world-space cell index, a glint is nailed to the ground:
/// it does not crawl when the camera moves, which is what lets TAA keep it.
fn glintOctave(
    p: vec2f,
    cell: f32,
    N: vec3f,
    H: vec3f,
    T: vec3f,
    B: vec3f,
    sharpness: f32
) -> f32 {
    let id = floor(p / cell);
    let r = hash22(id);
    let r2 = hash22(id + vec2f(19.73, 7.31));

    // Only a fraction of cells hold a grain facet oriented to catch anything.
    // Sand packs far more candidate grains per cell than snow crystals did.
    if (r2.x > 0.45) { return 0.0; }

    let centre = (id + 0.5 + (r - 0.5) * 0.72) * cell;
    let d = length(p - centre) / (cell * 0.17);
    let disc = clamp(1.0 - d * d, 0.0, 1.0);
    if (disc <= 0.0) { return 0.0; }

    // Tilt the facet off the surface normal by a random amount in the tangent
    // plane. Grains sit at wider random angles than snow crystals, so the tilt
    // range opens up and sparkle survives a higher sun.
    let ang = r.y * 6.28318530718;
    let tilt = 0.14 + r2.y * 0.38;
    let facet = normalize(N + (T * cos(ang) + B * sin(ang)) * tilt);

    let nh = clamp(dot(facet, H), 0.0, 1.0);
    return disc * pow(nh, sharpness);
}

/// Full glint response.
///
/// Two world-space octaves, each faded out once its cell drops under a few
/// pixels. That keeps them from aliasing into a shimmering carpet in the
/// mid-distance while never resizing a cell, which would make them crawl.
///
/// Gated on grazing view angle: sand sparkles hardest when you look *across*
/// it into the sun. The gate runs softer than the snow version, so grains
/// still catch light when the rider looks down at the trench walls.
fn snowGlints(
    worldXZ: vec2f,
    N: vec3f,
    V: vec3f,
    L: vec3f,
    pixelFootprint: f32,
    intensity: f32,
    grazeGate: f32
) -> f32 {
    if (intensity <= 0.0) { return 0.0; }

    let H = normalize(V + L);

    // Any stable tangent frame will do, the facets are random anyway.
    let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(N.y) > 0.95);
    let T = normalize(cross(up, N));
    let B = cross(N, T);

    // Grazing gate: 1 looking along the surface, 0 looking straight down.
    let NdotV = clamp(dot(N, V), 0.0, 1.0);
    let graze = pow(1.0 - NdotV, mix(1.0, 3.5, grazeGate));

    // Sun height gate, kept gentle: desert noon still sparkles, so the
    // high-sun rolloff only trims a third of the response.
    let NdotL = clamp(dot(N, L), 0.0, 1.0);
    let lightGate = smoothstep(0.02, 0.35, NdotL) * (1.0 - smoothstep(0.7, 1.0, NdotL) * 0.35);

    let gate = graze * lightGate;
    if (gate <= 0.001) { return 0.0; }

    var sum = 0.0;

    let cellA = 0.035;
    let fadeA = smoothstep(cellA * 0.55, cellA * 2.2, pixelFootprint);
    if (fadeA < 1.0) {
        sum += glintOctave(worldXZ, cellA, N, H, T, B, 420.0) * (1.0 - fadeA);
    }

    let cellB = 0.12;
    let fadeB = smoothstep(cellB * 0.55, cellB * 2.2, pixelFootprint);
    if (fadeB < 1.0) {
        sum += glintOctave(worldXZ + vec2f(53.1, 17.9), cellB, N, H, T, B, 800.0) * (1.0 - fadeB) * 1.35;
    }

    return sum * gate * intensity;
}

// ------------------------------------------------------------------- shadows

/// Poisson-ish disc, precomputed. Rotated per pixel so 12 taps look like far
/// more than 12.
const POISSON: array<vec2f, 12> = array<vec2f, 12>(
    vec2f(-0.326, -0.406), vec2f(-0.840, -0.074), vec2f(-0.696,  0.457),
    vec2f(-0.203,  0.621), vec2f( 0.962, -0.195), vec2f( 0.473, -0.480),
    vec2f( 0.519,  0.767), vec2f( 0.185, -0.893), vec2f( 0.507,  0.064),
    vec2f( 0.896,  0.412), vec2f(-0.322, -0.933), vec2f(-0.792, -0.598)
);

/// Percentage-closer *soft* shadows.
///
/// Two stages: search a small neighbourhood for occluders and estimate how far
/// in front of the receiver they sit, then size the PCF kernel by that distance.
/// Contact stays crisp, and a dune's shadow softens correctly as it runs out
/// across the field, which is the behaviour the low raking sun makes obvious.
/// Percentage-closer soft shadows, worked entirely in *world* units.
///
/// The usual formulation estimates the penumbra as a ratio of raw depth-buffer
/// values. That silently fails here: the cascades are orthographic over a range
/// of hundreds of metres, so a two-metre step between blocker and receiver is a
/// few thousandths in NDC, the estimate rounds to nothing, and the filter
/// collapses to one texel, pin-sharp shadows regardless of how far the occluder
/// actually is. Converting to metres first is what makes the softening real.
///
/// `depthRange` is the cascade's far-minus-near in metres; `orthoWidth` its
/// world extent, which turns a distance in metres into a distance in UV.
fn pcssShadow(
    shadowMap: texture_2d<f32>,
    shadowSamp: sampler,
    uv: vec2f,
    receiverDepth: f32,
    texelSize: f32,      // one shadow texel, in UV
    depthRange: f32,     // metres spanned by NDC z 0..1
    orthoWidth: f32,     // metres spanned by UV 0..1
    softness: f32,       // multiplier on the sun's angular size
    noiseRot: f32,
    biasWorld: f32,      // depth bias, metres
    planeNdcPerUV: vec2f // receiver's own depth slope, NDC z per unit UV
) -> f32 {
    let bias = biasWorld / depthRange;

    // ---- receiver-plane depth bias ---------------------------------------
    // Both loops below sample the map *away* from the shading point, and then
    // have to decide whether what they found is an occluder. Comparing against
    // the shading point's own depth is only valid if the surface is flat in
    // light space, and under a 13-degree sun it is nothing of the sort: the
    // light meets level sand at 77 degrees from the normal, so the surface's own
    // depth falls 1.8 * tan(77) = 7.8 m across the 1.8 m blocker search radius,
    // against a bias measured in centimetres. Every offset sample then reports
    // the sand as its own occluder and the cascade floods solid black.
    //
    // That flood is also why the artefact looked camera-driven: the search
    // radius is capped in metres, so it only exceeds the bias in the coarser
    // cascades, and which cascade a pixel lands in is a function of its distance
    // from the *camera*. Orbiting or zooming moved the boundary, and the flood
    // moved with it.
    //
    // So the comparison depth is extrapolated along the receiver's own plane to
    // wherever the sample was taken. `planeNdcPerUV` is that plane's gradient,
    // built from the surface normal in the light's basis, so it is exact for a
    // locally planar receiver, which at texel scale a heightfield is.
    let planeAt = planeNdcPerUV;

    // Widest penumbra we will ever produce, in UV, also the search radius,
    // since an occluder further away than this cannot soften anything more.
    let maxPenumbraUV = min(24.0 * texelSize, 1.8 / orthoWidth);

    let cs = cos(noiseRot);
    let sn = sin(noiseRot);
    let rot = mat2x2f(cs, -sn, sn, cs);

    // ---- blocker search --------------------------------------------------
    // Accumulates how far in front of the *plane* each blocker sits, rather than
    // its raw depth, so the penumbra estimate below inherits the same correction.
    var blockerDepthSum = 0.0;
    var blockerCount = 0.0;

    for (var i = 0; i < 8; i++) {
        let off = rot * POISSON[i] * maxPenumbraUV;
        let s = clamp(uv + off, vec2f(0.0), vec2f(1.0));
        let d = textureSampleLevel(shadowMap, shadowSamp, s, 0.0).r;
        let cmp = receiverDepth + dot(off, planeAt) - bias;
        if (d < cmp) {
            blockerDepthSum += cmp - d;
            blockerCount += 1.0;
        }
    }

    // Nothing in front of the receiver: fully lit, and we skip the filter.
    if (blockerCount < 0.5) { return 1.0; }

    // ---- penumbra estimate ------------------------------------------------
    // Similar triangles, in metres. The sun subtends about half a degree, so a
    // blocker d metres in front of the receiver casts a penumbra of roughly
    // 0.0093*d, `softness` opens that up, because pure geometric penumbra is
    // tighter than sand actually looks once sky light fills the shadow.
    let blockerDist = (blockerDepthSum / blockerCount) * depthRange;
    let penumbraWorld = blockerDist * 0.0093 * softness;
    let filterR = clamp(penumbraWorld / orthoWidth, texelSize, maxPenumbraUV);

    // ---- filter -----------------------------------------------------------
    var lit = 0.0;
    for (var i = 0; i < 12; i++) {
        let off = rot * POISSON[i] * filterR;
        let s = clamp(uv + off, vec2f(0.0), vec2f(1.0));
        let d = textureSampleLevel(shadowMap, shadowSamp, s, 0.0).r;
        let cmp = receiverDepth + dot(off, planeAt) - bias;
        lit += select(1.0, 0.0, d < cmp);
    }

    return lit / 12.0;
}

// ---------------------------------------------------------------- SH ambient

/// Irradiance from 9 spherical-harmonic coefficients, the standard Ramamoorthi
/// & Hanrahan convolution. Cheap, and for a sky this smooth it is exact enough
/// that a cubemap lookup would only cost bandwidth.
fn shIrradiance(n: vec3f, sh: array<vec4f, 9>) -> vec3f {
    let c1 = 0.429043;
    let c2 = 0.511664;
    let c3 = 0.743125;
    let c4 = 0.886227;
    let c5 = 0.247708;

    return
        sh[0].rgb * c4
        + sh[1].rgb * 2.0 * c2 * n.y
        + sh[2].rgb * 2.0 * c2 * n.z
        + sh[3].rgb * 2.0 * c2 * n.x
        + sh[4].rgb * 2.0 * c1 * n.x * n.y
        + sh[5].rgb * 2.0 * c1 * n.y * n.z
        + sh[6].rgb * (c3 * n.z * n.z - c5)
        + sh[7].rgb * 2.0 * c1 * n.x * n.z
        + sh[8].rgb * c1 * (n.x * n.x - n.y * n.y);
}

// ------------------------------------------------------------------- helpers

/// Reoriented normal mapping: blends a detail normal onto a base normal
/// without the base's tilt being lost, unlike a naive add-and-normalise.
fn blendNormalRNM(base: vec3f, detail: vec3f) -> vec3f {
    let t = base + vec3f(0.0, 0.0, 1.0);
    let u = detail * vec3f(-1.0, -1.0, 1.0);
    return normalize(t * dot(t, u) - u * t.z);
}

/// Build a world normal from a heightfield gradient. `d` is (dH/dx, dH/dz).
fn normalFromGradient(d: vec2f) -> vec3f {
    return normalize(vec3f(-d.x, 1.0, -d.y));
}

/// Luminance, Rec.709.
fn luma(c: vec3f) -> f32 {
    return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}
