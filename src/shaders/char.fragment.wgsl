// -----------------------------------------------------------------------------
// The stillsuit fabric material, shared by the skinned rider body and the
// simulated scarf and cloak garments.
//
// A plain PBR dielectric is the wrong model for cloth and looks it. Three terms
// carry the difference:
//
//   sheen        A retroreflective lobe from the fibres standing proud of the
//                surface. It is why wool has a bright *rim* rather than a
//                bright *highlight*, and it is the single term that stops this
//                reading as painted plastic. Charlie distribution, which is an
//                inverted Gaussian: energy piles up at grazing angles instead
//                of around the mirror direction.
//   anisotropy   The weave has a direction. A GGX lobe stretched along the warp
//                gives the soft directional streak real woven cloth has, and it
//                is what makes the mantle's shoulder read as a fabric plane and
//                not a shaded cylinder.
//   transmission Thin fabric over a lit edge glows. Same back-scatter term the
//                snow uses, which is not a coincidence — it is the same physics
//                at a different mean free path.
//
// On top of that a procedural weave supplies a normal and a cavity at a scale
// far below the geometry, faded out by pixel footprint so it never aliases.
//
// Everything downstream of the BRDF — cascade selection, PCSS, aerial
// perspective — is the identical code the snow runs, from shared includes. The
// character has to sit in the same light as the field or it will look pasted on
// no matter how good the fabric is.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vViewDist: f32;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;

uniform cascadeMatrices: array<mat4x4f, 3>;
uniform cascadeSplits: vec4f;
uniform cascadeParams: array<vec4f, 3>;
uniform shadowTexel: f32;
uniform shadowSoftness: f32;
uniform shadowBias: f32;

/// Per material slot: rgb = albedo, a = base roughness. The rgb half is
/// superseded by stillsuitAlbedo below; roughness still comes from here.
uniform matAlbedo: array<vec4f, 8>;
/// Per material slot: (sheen, anisotropy, transmission, weave depth).
uniform matParams: array<vec4f, 8>;

uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform ambientIntensity: f32;
uniform sssStrength: f32;
/// Weave threads per metre. UVs arrive in metres of surface, so this is the
/// only place the physical scale of the cloth is decided.
uniform weaveDensity: f32;
uniform screenSize: vec2f;

uniform spellLightPos: array<vec4f, 4>;
uniform spellLightCol: array<vec4f, 4>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

/// Charlie sheen distribution. `roughness` here is the fibre roughness, and it
/// wants to be high — 0.3 or below turns the rim into a hard line.
fn dCharlie(NdotH: f32, roughness: f32) -> f32 {
    let invR = 1.0 / max(0.05, roughness);
    let cos2h = NdotH * NdotH;
    let sin2h = max(1.0 - cos2h, 1e-4);
    return (2.0 + invR) * pow(sin2h, invR * 0.5) / (2.0 * PI);
}

/// Ashikhmin's visibility term — cheap, and the only one that keeps sheen
/// energy sane at grazing angles where the whole lobe lives.
fn vAshikhmin(NdotV: f32, NdotL: f32) -> f32 {
    return 1.0 / max(1e-4, 4.0 * (NdotL + NdotV - NdotL * NdotV));
}

/// Anisotropic GGX, Burley's parameterisation.
fn dGGXAniso(TdotH: f32, BdotH: f32, NdotH: f32, ax: f32, ay: f32) -> f32 {
    let a2 = ax * ay;
    let d = vec3f(ay * TdotH, ax * BdotH, a2 * NdotH);
    let d2 = dot(d, d);
    if (d2 < 1e-9) { return 0.0; }
    let b2 = a2 / d2;
    return a2 * b2 * b2 / PI;
}

/// Procedural plain weave: a tangent-space normal in xy and a cavity in z.
///
/// Warp and weft alternate which one is on top, and the one on top gets the
/// stronger ridge. That alternation is the whole read — two crossed sine
/// ridges without it look like a grid, not a textile.
fn weave(uv: vec2f) -> vec3f {
    let p = uv * 6.28318530718;
    let warp = sin(p.x);
    let weft = sin(p.y);
    let over = smoothstep(-0.35, 0.35, warp * weft);
    let nx = cos(p.x) * mix(0.30, 1.0, over);
    let ny = cos(p.y) * mix(1.0, 0.30, over);
    // Cavity is deepest where neither thread is at its crown.
    let cav = 0.55 + 0.45 * max(abs(warp), abs(weft));
    return vec3f(nx, ny, cav);
}

/// Karis' analytic split-sum environment BRDF.
///
/// Not an optimisation — a correction. Multiplying prefiltered sky radiance by
/// `fresnelSchlickRough` alone overestimates badly at grazing angles on a rough
/// surface: the roughness clamp makes the reflectance run to `1 - roughness`
/// there, which for wool is 0.2 of the *whole sky* on every silhouette pixel.
/// The result was a navy robe rendering as pale grey whenever the camera looked
/// across it, with a dark albedo that had nothing to do with the outcome.
fn envBRDFApprox(f0: vec3f, roughness: f32, NdotV: f32) -> vec3f {
    let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022);
    let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
    let r = vec4f(roughness) * c0 + c1;
    let a004 = min(r.x * r.x, exp2(-9.28 * NdotV)) * r.x + r.y;
    return f0 * (-1.04 * a004 + r.z) + (1.04 * a004 + r.w);
}

/// Screen-space cotangent frame. Works identically for the skinned body and the
/// Catmull-Rom garments, neither of which carries an authored tangent.
fn cotangentFrame(N: vec3f, dp1: vec3f, dp2: vec3f, duv1: vec2f, duv2: vec2f) -> mat3x3f {
    let dp2perp = cross(dp2, N);
    let dp1perp = cross(N, dp1);
    let T = dp2perp * duv1.x + dp1perp * duv2.x;
    let Bv = dp2perp * duv1.y + dp1perp * duv2.y;
    let invmax = inverseSqrt(max(max(dot(T, T), dot(Bv, Bv)), 1e-12));
    return mat3x3f(T * invmax, Bv * invmax, N);
}

/// Stillsuit palette, keyed by the material slots in character/build.js.
///
/// The palette lives here because character.js still uploads the old snow
/// colours through matAlbedo, and the rider look has to land regardless.
/// Values are linear and deliberately dark: AgX compresses hard, and the
/// rider reads as a near-black silhouette against bright sand with spice
/// orange accents at the face wrap, bands, and cuffs. Slot 7 is the pale
/// bone of the maker hooks. If the CEO later updates the PALETTE table in
/// character.js, keep the two in sync or drop this override.
fn stillsuitAlbedo(slot: i32) -> vec3f {
    switch (slot) {
        case 0: { return vec3f(0.020, 0.016, 0.014); }  // stillsuit body
        case 1: { return vec3f(0.052, 0.037, 0.025); }  // cloak, dark umber
        case 2: { return vec3f(0.130, 0.092, 0.055); }  // sand cloth layer
        case 3: { return vec3f(0.048, 0.031, 0.020); }  // leather
        case 4: { return vec3f(0.110, 0.065, 0.045); }  // skin in shade
        case 5: { return vec3f(0.560, 0.145, 0.018); }  // spice orange trim
        case 6: { return vec3f(0.220, 0.155, 0.092); }  // sandy hood trim
        default: { return vec3f(0.380, 0.315, 0.225); } // maker hook bone
    }
}

/// Panel strength per slot: how much quilted panel contrast the material
/// carries. Cloth slots get the full treatment. Skin and hook bone stay
/// smooth, leather sits between.
fn panelAmt(slot: i32) -> f32 {
    switch (slot) {
        case 0: { return 1.0; }
        case 1: { return 0.85; }
        case 2: { return 0.9; }
        case 3: { return 0.45; }
        case 5: { return 0.7; }
        case 6: { return 0.35; }
        default: { return 0.0; }
    }
}

/// Warm rim strength per slot. Dark cloth gets the strongest edge so the
/// silhouette separates from bright sand. Skin stays quiet.
fn rimAmt(slot: i32) -> f32 {
    switch (slot) {
        case 0: { return 1.0; }
        case 1: { return 0.9; }
        case 2: { return 0.7; }
        case 3: { return 0.8; }
        case 4: { return 0.35; }
        case 5: { return 1.2; }
        case 6: { return 0.6; }
        default: { return 0.7; }
    }
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;

    // Garments are open sheets and the hood is a shell, so the camera sees both
    // sides of nearly everything. Rather than depend on winding — which for
    // procedurally lofted geometry is one sign error away from inside-out — the
    // normal is simply turned to face the viewer. For a surface this thin that
    // is also physically the right answer.
    var N = normalize(input.vNormal);
    let twoSided = dot(N, V) < 0.0;
    if (twoSided) { N = -N; }
    let geoN = N;

    let slot = clamp(i32(input.vAux.x + 0.5), 0, 7);
    let alb4 = uniforms.matAlbedo[slot];
    let par = uniforms.matParams[slot];
    var albedo = stillsuitAlbedo(slot);
    var roughness = alb4.a;
    let sheenAmt = par.x;
    let aniso = par.y;
    let transmit = par.z;
    let weaveDepth = par.w;

    // ------------------------------------------------------------ weave detail
    let wuv = input.vUV * uniforms.weaveDensity;
    let dp1 = dpdx(world);
    let dp2 = dpdy(world);
    let duv1 = dpdx(wuv);
    let duv2 = dpdy(wuv);
    let TBN = cotangentFrame(N, dp1, dp2, duv1, duv2);

    // Fade the weave out once a thread is under a pixel, or it aliases into a
    // crawling moire — the same footprint logic the snow's detail layers use.
    // At two hundred threads a metre this means the weave only exists in the
    // near field, which is exactly where a real one is visible.
    let uvFoot = max(length(duv1), length(duv2));
    let weaveFade = 1.0 - smoothstep(0.10, 0.45, uvFoot);
    var cavity = 1.0;
    if (weaveDepth > 0.001 && weaveFade > 0.001) {
        let w = weave(wuv);
        N = normalize(N + (TBN[0] * w.x + TBN[1] * w.y) * weaveDepth * weaveFade * 0.5);
        cavity = mix(1.0, w.z, weaveFade * 0.8);
    }

    // Quilted panels at roughly five centimetres. The fine weave above fades
    // out well before gameplay distance, so this coarser layer carries the
    // textile read at range: alternating panel tone, a dark seam, a lighter
    // crown where each panel bulges, and stitch dashes inside the seam.
    // UVs arrive in metres, so the cell size is physical on every part.
    // One fwidth drives the fade, keeping seams clean as panels shrink
    // toward a pixel.
    let pAmt = panelAmt(slot);
    var panelCavity = 1.0;
    var stitch = 0.0;
    if (pAmt > 0.001) {
        let cell = input.vUV * vec2f(16.0, 20.0);
        let fw = max(fwidth(cell.x), fwidth(cell.y));
        let panelFade = 1.0 - smoothstep(0.35, 0.9, fw);
        if (panelFade > 0.001) {
            let g = abs(fract(cell) - 0.5);
            let seamDist = 0.5 - max(g.x, g.y);
            let seamW = max(fw * 0.9, 0.035);
            let seam = 1.0 - smoothstep(0.0, seamW, seamDist);
            let parity = step(0.5, fract((floor(cell.x) + floor(cell.y)) * 0.5));
            let tone = mix(0.87, 1.15, parity);
            let crown = smoothstep(0.0, 0.5, seamDist);
            albedo *= mix(1.0, tone * (0.82 + 0.28 * crown), panelFade * pAmt);
            albedo *= 1.0 - seam * 0.45 * panelFade * pAmt;
            panelCavity = 1.0 - seam * 0.35 * panelFade * pAmt;
            roughness = clamp(roughness + seam * 0.08 * panelFade, 0.05, 1.0);
            let stitchLine = 1.0 - smoothstep(0.0, max(fw, 0.02), abs(seamDist - 0.075));
            let dash = step(0.45, fract((cell.x + cell.y) * 3.0));
            stitch = stitchLine * dash * panelFade * pAmt;
        }

        // Coarse twill ribs, four threads per period on the diagonal. This
        // layer survives at distances where single threads fall under a
        // pixel, then fades on the same footprint logic.
        let twillFade = 1.0 - smoothstep(0.25, 0.7, uvFoot * 0.354);
        let twill = sin((wuv.x + wuv.y) * 1.5707963);
        albedo *= 1.0 + twill * 0.05 * twillFade * pAmt;
        roughness = clamp(roughness + twill * 0.03 * twillFade * pAmt, 0.05, 1.0);
    }

    // Slub: real yarn is not uniform, and a little variation in the base tone
    // does more for "this is a woven thing" than another specular term. Runs at
    // centimetre scale, an order of magnitude coarser than the weave, so unlike
    // the weave it survives to the distance the figure is actually seen at.
    let slub = noise2(input.vUV * vec2f(9.0, 26.0)) * 0.5 + 0.5;
    albedo *= 0.90 + 0.20 * slub;
    roughness = clamp(roughness * (0.94 + 0.12 * slub), 0.05, 1.0);

    // Wind-blown sand dusting. Up-facing cloth collects a pale film, broken
    // up by the same slub noise, so shoulders and hood crown read dusty
    // while vertical surfaces stay dark. Spice trim keeps most of its fire.
    let dustFace = smoothstep(0.15, 0.9, geoN.y);
    // The suit body and the spice trim keep their dark and saturated reads
    // against sand. The cloak collects the most dust, which separates it
    // from the suit at the shoulders.
    var dustAmt = 0.30;
    if (slot == 0) { dustAmt = 0.20; }
    if (slot == 1) { dustAmt = 0.38; }
    if (slot == 5) { dustAmt = 0.10; }
    if (slot == 7) { dustAmt = 0.05; }
    albedo = mix(albedo, vec3f(0.320, 0.225, 0.125),
                 dustFace * (0.30 + 0.45 * slub) * dustAmt);

    // Spice thread stitches on dark cloth, dark thread on the spice trim.
    // Applied after dust so the stitch line stays readable.
    let stitchCol = select(vec3f(0.050, 0.020, 0.010),
                           vec3f(0.500, 0.160, 0.030), slot != 5);
    albedo = mix(albedo, stitchCol, stitch * 0.6);

    // Baked at the vertex, times the weave cavity. No screen-space occlusion:
    // it is a two-metre silhouette against forty metres of snow, and the pass
    // does not pay for itself on this content.
    var ao = input.vAux.y * cavity * panelCavity;

    // ------------------------------------------------------------- lighting
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    let noiseRot = ign(input.position.xy) * 6.28318530718;

    var shadow = 1.0;
    if (NdotL > -0.4) {
        shadow = sunShadow(world, geoN, input.vViewDist, noiseRot);
    }

    let sun = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;

    // --- diffuse -----------------------------------------------------------
    // Wrapped a little: fabric is not opaque at fibre scale, and the terminator
    // on a sleeve is genuinely soft.
    let diff = wrapDiffuse(NdotL, 0.18);
    var color = albedo * INV_PI * sun * diff * shadow;

    // --- transmission through thin cloth -----------------------------------
    if (transmit > 0.001) {
        let back = backScatter(N, L, V, 0.4, 4.0, 1.0);
        color += sun * albedo * back * transmit * uniforms.sssStrength
               * mix(0.35, 1.0, shadow);
    }

    // --- specular: anisotropic weave ---------------------------------------
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let NdotH = clamp(dot(N, H), 0.0, 1.0);
        let VdotH = clamp(dot(V, H), 0.0, 1.0);

        let ar = max(0.04, roughness * roughness);
        let ax = ar * (1.0 + aniso);
        let ay = ar / (1.0 + aniso);
        let D = dGGXAniso(dot(TBN[0], H), dot(TBN[1], H), NdotH, ax, ay);
        let Vis = visSmithGGXCorrelated(NdotV, max(NdotL, 1e-4), roughness);
        let F = fresnelSchlick(VdotH, vec3f(0.035));
        color += sun * D * Vis * F * NdotL * shadow;

        // --- sheen ---------------------------------------------------------
        // Tinted toward the albedo but desaturated: fibre scatter is closer to
        // white than the bulk colour, which is why the dark suit rims warm.
        //
        // Two corrections, both learned by looking at the render rather than at
        // the paper. First, the Ashikhmin visibility term runs away when both
        // cosines are small, so the lobe is clamped. Second — and this is the
        // one that mattered — Charlie is an *inverted* distribution: it is near
        // its peak everywhere except close to the mirror direction, so applied
        // flat it is not a rim, it is a uniform veil over the entire garment.
        // At full strength it lifted a navy robe to the same value as the snow
        // behind it and erased the silhouette completely.
        //
        // The grazing gate puts the energy back where fibre scatter actually
        // shows: the edge, where the line of sight passes along the pile rather
        // than into it.
        let sheenTint = mix(vec3f(1.0), normalize(albedo + 1e-4), 0.35);
        let ds = dCharlie(NdotH, 0.42);
        let graze = 0.16 + 0.84 * pow(1.0 - NdotV, 2.0);
        let sheenLobe = min(ds * vAshikhmin(NdotV, max(NdotL, 1e-4)) * NdotL, 0.25);
        color += sun * sheenTint * sheenLobe * graze * sheenAmt * shadow;
    }

    // --- ambient ------------------------------------------------------------
    var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    // Bounce off the sand. A rider over a bright dune field is lit from
    // below almost as much as from above, warm tinted, and leaving it out is
    // what makes characters composited into desert scenes look cut out.
    let up = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
                * uniforms.ambientIntensity * 0.45 * up
                * vec3f(1.18, 0.96, 0.68);

    color += albedo * INV_PI * irradiance * ao;

    // Ambient sheen: the sky wrapping around a fuzzy silhouette. Cheap, and it
    // is most of what reads as "fuzz" when the sun is behind the figure. Kept
    // deliberately small — this term is albedo-independent, so any generosity
    // here erases the difference between a dark robe and a light one.
    let rim = pow(1.0 - NdotV, 4.0);
    let skyAmb = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity * INV_PI;
    color += skyAmb * rim * sheenAmt * 0.55 * ao;

    // Ambient specular from the sky at a roughness-selected mip.
    let R = reflect(-V, N);
    let mip = sqrt(roughness) * 6.0;
    let skyRefl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), mip).rgb;
    color += skyRefl * envBRDFApprox(vec3f(0.035), roughness, NdotV)
           * uniforms.ambientIntensity * ao;

    // --- spell light --------------------------------------------------------
    // The caster is standing inside the thing they are casting, so this is the
    // one material where the spell lights are almost always the *dominant*
    // source: a low desert sun is behind the rider for much of the framing,
    // and a dark stillsuit lit only by sky ambient is a silhouette. A spice
    // ribbon at arm's length is what puts light back on the front of it.
    //
    // Wrapped harder than the sun's diffuse, because at half a metre the light
    // is a broad source rather than a point, and thin cloth over a bright
    // emitter genuinely does carry light around the fold.
    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingSurface(
            world, N, V, albedo, vec3f(0.035), roughness, 0.35,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        ) * ao;
    }

    // Warm silhouette rim. The rider is a dark figure against bright sand,
    // and the edge is where that read is won or lost. A spice tinted rim,
    // strongest when the sun sits behind the figure, draws the outline
    // without lifting the whole garment. The cubic falloff keeps it on the
    // edge pixels alone.
    let rimEdge = pow(1.0 - NdotV, 3.0);
    let backlit = clamp(0.5 - 0.5 * dot(V, L), 0.0, 1.0);
    color += sun * vec3f(1.0, 0.52, 0.24) * rimEdge
           * (0.015 + 0.075 * backlit) * rimAmt(slot) * mix(0.35, 1.0, shadow);

    // Spice trim glow. A small emissive floor keeps the face wrap, bands,
    // and cuffs saturated in shade, and the rim term pushes edge pixels
    // toward the bloom threshold so the trim traces the silhouette.
    if (slot == 5) {
        color += vec3f(0.560, 0.145, 0.018)
               * (0.10 + 0.55 * rimEdge + 0.10 * max(NdotL, 0.0) * shadow);
    }

    // ------------------------------------------------------- aerial perspective
    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    fragmentOutputs.color = vec4f(color, 1.0);
}
