#include<snowNoise>
#include<snowAtmosphere>
#include<snowShading>
#include<snowRidge>

varying vDir: vec3f;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;

uniform sunDir: vec3f;
uniform sunColor: vec3f;
uniform sunIntensity: f32;
uniform time: f32;
uniform windDir: vec2f;
uniform cloudAmount: f32;
uniform cameraPosition: vec3f;
/// Direct solar irradiance at the ground, on the same scale the LUT stores
/// radiance in — so the range is lit by the identical number the snow is.
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform ambientIntensity: f32;
/// Peak height of the far range, metres. Zero switches it off entirely.
uniform ridgeAmp: f32;

// The field's own aerial perspective, so the range can be hazed by the same
// atmosphere the snow in front of it is. See `shadeRidge`.
uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;

/// Radial optical density for the ringed desert moon's gossamer ring plane.
/// Ring spans r in [1.38, 2.35] planet radii with a Cassini gap near 1.82.
fn planetRingDensity(rRad: f32) -> f32 {
    if (rRad < 1.38 || rRad > 2.35) { return 0.0; }
    let innerFade = smoothstep(1.38, 1.44, rRad);
    let outerFade = 1.0 - smoothstep(2.26, 2.35, rRad);
    let gapDist = (rRad - 1.82) / 0.048;
    let cassini = 1.0 - 0.88 * exp(-gapDist * gapDist);
    let bands = clamp(
        0.64 + 0.24 * sin(rRad * 26.0) + 0.12 * cos(rRad * 61.0 + 1.1),
        0.16, 1.0
    );
    return innerFade * outerFade * cassini * bands * 0.62;
}

/// Shade a point on the far desert mesa / Shield-Wall ring.
///
/// Horizontal stratified sandstone & dark basalt escarpments capped by
/// sun-baked ochre dust on flat plateau table-tops, sharing the ground's exact
/// SH ambient and aerial perspective convergence so the horizon has zero seam.
fn shadeRidge(hit: RidgeHit, dir: vec3f) -> vec3f {
    let N = hit.normal;
    let L = uniforms.sunDir;
    let V = -dir;

    let steep = 1.0 - N.y;
    let capMask = clamp(1.0 - smoothstep(0.14, 0.42, steep), 0.0, 1.0);

    // Horizontal sedimentary strata with subtle tectonic warp across XZ.
    let warp = noise2(hit.pos * 0.00035) * 95.0;
    let strataY = hit.height + warp;
    let bedA = 0.5 + 0.5 * sin(strataY * 0.055);
    let bedB = 0.5 + 0.5 * sin(strataY * 0.145 + 1.7 + noise2(hit.pos * 0.0012) * 2.2);
    let strata = clamp(bedA * 0.65 + bedB * 0.35, 0.0, 1.0);

    let basaltDark = vec3f(0.085, 0.064, 0.052);
    let sandstoneBand = vec3f(0.16, 0.11, 0.078);
    let cliffCol = mix(basaltDark, sandstoneBand, strata);

    let plateauDust = vec3f(0.56, 0.38, 0.22) * (0.94 + 0.12 * bedA);
    let albedo = mix(cliffCol, plateauDust, capMask);

    let shadow = ridgeShadow(hit.pos, hit.height, L, uniforms.ridgeAmp);

    const INV_PI: f32 = 0.31830988618;
    // Tighter rock wrap diffuse on sheer basalt faces, slightly softer on dusty caps.
    let diff = wrapDiffuse(dot(N, L), mix(0.08, 0.28, capMask));
    var col = albedo * INV_PI * uniforms.sunRadiance * diff * shadow;

    // Restrained golden dust-rim scatter on backlit cliffs.
    let backLit = pow(clamp(dot(dir, L), 0.0, 1.0), 5.0);
    let rim = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 3.0);
    col += uniforms.sunRadiance * vec3f(0.42, 0.29, 0.16)
         * backLit * rim * 0.12 * mix(0.35, 1.0, shadow);

    // Sky fill from the shared SH irradiance.
    col += albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;

    // Subtle desert floor dust bounce onto lower escarpment flanks.
    col += albedo * INV_PI * shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
         * uniforms.ambientIntensity * 0.18 * clamp(-N.y * 0.5 + 0.5, 0.0, 1.0)
         * mix(0.5, 1.0, capMask);

    // ---- aerial perspective (identical convergence to the ground clipmap) ---
    let hitPos = vec3f(hit.pos.x, hit.height, hit.pos.y);
    let t = aerialTransmittance(
        uniforms.cameraPosition, hitPos,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart
    );
    let ext = clamp(1.0 - pow(t, uniforms.aerialStrength), 0.0, 1.0);

    let inscatter = aerialInscatterSky(
        skyLUT, skyLUTSampler, dir, L, uniforms.sunRadiance, ext
    );

    return mix(col, inscatter, ext);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let dir = normalize(input.vDir);
    let uv = dirToLatLong(dir);

    var col = textureSampleLevel(skyLUT, skyLUTSampler, uv, 0.0).rgb;

    // -------------------------------------- giant pale ringed desert moon
    // Evaluated AFTER skyLUT and BEFORE ridgeMarch + cirrus + dust veil so
    // distant mesas silhouette cleanly in front of the planet and its rings.
    const PLANET_DIR: vec3f = normalize(vec3f(0.3350, 0.1994, -0.9209));
    const PLANET_ANG: f32 = 0.056;
    let pDot = dot(dir, PLANET_DIR);
    if (pDot > 0.972) {
        const INV_PI_P: f32 = 0.31830988618;
        let pR = sin(PLANET_ANG);
        let pRight = normalize(cross(vec3f(0.0, 1.0, 0.0), PLANET_DIR));
        let pUp = cross(PLANET_DIR, pRight);
        let ringN = normalize(pUp * 0.86 + pRight * 0.36 - PLANET_DIR * 0.36);

        let disc = pDot * pDot - (1.0 - pR * pR);
        let hitSphere = disc > 0.0;
        var tSphere = 1e6;
        var sphereCover = 0.0;
        var planetRad = vec3f(0.0);

        if (hitSphere) {
            tSphere = pDot - sqrt(disc);
            let hitS = dir * tSphere;
            let sNorm = normalize(hitS - PLANET_DIR);
            let sNdotV = clamp(dot(sNorm, -dir), 0.0, 1.0);
            sphereCover = smoothstep(0.0, 0.06, sNdotV);

            let sNdotL = dot(sNorm, uniforms.sunDir);
            let lit = max(sNdotL + 0.04, 0.0) / 1.04;
            let phase = smoothstep(-0.04, 0.14, sNdotL) * pow(lit, 0.78);
            let limb = pow(sNdotV, 0.32) * smoothstep(0.0, 0.08, sNdotV);

            // Ring shadow cast onto the planet sphere.
            var ringSh = 1.0;
            let denomSh = dot(uniforms.sunDir, ringN);
            if (abs(denomSh) > 1e-4) {
                let tSh = dot(PLANET_DIR - hitS, ringN) / denomSh;
                if (tSh > 0.0) {
                    let shRad = length((hitS + uniforms.sunDir * tSh - PLANET_DIR) / pR);
                    let shDens = planetRingDensity(shRad);
                    ringSh = 1.0 - shDens * 0.68;
                }
            }

            // Subtle dusty surface latitude bands via 3D noise.
            let lat = dot(sNorm, ringN);
            let surfN = noise3(sNorm * 5.2 + vec3f(1.3, 4.1, 2.7)) * 0.5 + 0.5;
            let bands = 0.86 + 0.14 * sin(lat * 15.0 + surfN * 2.4) + 0.08 * (surfN - 0.5);
            let moonAlb = vec3f(0.86, 0.77, 0.65) * bands;

            planetRad = moonAlb * INV_PI_P * uniforms.sunRadiance * phase * limb * ringSh;
        }

        // Tilted gossamer ring plane intersection.
        var ringRad = vec3f(0.0);
        let denomR = dot(dir, ringN);
        if (abs(denomR) > 1e-4) {
            let tRing = dot(PLANET_DIR, ringN) / denomR;
            if (tRing > 0.0) {
                let hitR = dir * tRing;
                let relRing = hitR - PLANET_DIR;
                let rRad = length(relRing) / pR;
                let rDens = planetRingDensity(rRad);
                if (rDens > 0.001) {
                    // Planet shadow cast onto the anti-solar back ring arm.
                    var planetSh = 1.0;
                    let bSh = dot(relRing, uniforms.sunDir);
                    if (bSh < 0.0) {
                        let perp2 = dot(relRing, relRing) - bSh * bSh;
                        planetSh = smoothstep(pR * 0.96, pR * 1.04, sqrt(max(perp2, 0.0)));
                    }

                    let scatter = 0.48 + 0.35 * max(0.0, dot(dir, uniforms.sunDir));
                    ringRad = vec3f(0.88, 0.78, 0.64) * INV_PI_P * uniforms.sunRadiance
                            * rDens * scatter * planetSh;

                    if (hitSphere) {
                        if (tRing < tSphere) {
                            // Front ring arm attenuates the lit crescent behind it.
                            planetRad *= (1.0 - rDens * 0.62);
                        } else {
                            // Back ring arm is occluded by the planet disc.
                            ringRad *= (1.0 - sphereCover);
                        }
                    }
                }
            }
        }

        // Physical additive atmospheric veiling so the unlit night side equals
        // the exact sky colour (zero dark cutout).
        let atmT = exp(-0.14 / max(dir.y + 0.09, 0.09));
        col += (planetRad + ringRad) * atmT;
    }

    // ------------------------------------------------------- far-field range
    // Above the band the march's ceiling test rejects immediately, so the upper
    // bound is only there to skip the call.
    //
    // The lower bound reaches well *below* the horizon on purpose, and an earlier
    // version's did not. Fading the range out at a fixed elevation angle drew a
    // dead straight horizontal line under the whole massif — a ruler across the
    // frame, which is the one thing a landscape never has. A real range's feet are
    // hidden by the land in front of it, and here that happens for free: the
    // clipmap is drawn *after* the sky and covers everything below its own
    // silhouette, so letting the range paint down past the horizon lets the near
    // dunes occlude it exactly where they actually stand. A ray at -0.05 from eye
    // height meets the ground inside eighty metres, so there is nowhere it can
    // escape the terrain and show a base.
    if (uniforms.ridgeAmp > 1.0 && dir.y < 0.230 && dir.y > -0.050) {
        let hit = ridgeMarch(uniforms.cameraPosition, dir, uniforms.ridgeAmp);
        if (hit.hit) {
            col = shadeRidge(hit, dir);
        }
    }

    let mu = dot(dir, uniforms.sunDir);

    // ----------------------------------------- warm low-altitude dust veil
    // Subtle suspended desert dust strata just above the horizon (strictly zero
    // at dir.y <= 0.0 so the clipmap horizon seam stays seamless).
    if (dir.y > 0.0 && dir.y < 0.20) {
        let hBand = smoothstep(0.0, 0.038, dir.y) * (1.0 - smoothstep(0.085, 0.20, dir.y));
        let az = atan2(dir.x, dir.z);
        let drift = dot(uniforms.windDir, vec2f(0.7, 0.7)) * uniforms.time * 0.012;
        let dustStrata = 0.65 + 0.35 * noise2(vec2f(az * 2.4 + drift, dir.y * 28.0));
        let sunWarm = 0.65 + 0.55 * pow(max(0.0, mu * 0.5 + 0.5), 3.0);
        let dustTint = mix(vec3f(0.62, 0.44, 0.27), uniforms.sunColor * 0.95, 0.42);
        let veil = hBand * dustStrata * 0.14;
        col = mix(col, dustTint * (0.55 + uniforms.sunIntensity * 0.14) * sunWarm, veil);
    }

    // ---------------------------------------------------------- solar disc
    // ~0.53 degrees across, with limb darkening. The glow around it is the
    // aureole: forward-scattered light in the first few degrees, which at this
    // sun elevation is a large part of why the horizon reads warm.
    let discCos = cos(0.0046);
    if (mu > discCos) {
        let r = sqrt(max(0.0, 1.0 - mu * mu)) / 0.0046;
        let limb = pow(max(0.0, 1.0 - r * r * 0.72), 0.42);
        col += uniforms.sunColor * uniforms.sunIntensity * 42.0 * limb;
    }
    let aureole = pow(max(0.0, mu), 1400.0) * 5.5 + pow(max(0.0, mu), 64.0) * 0.28;
    col += uniforms.sunColor * uniforms.sunIntensity * aureole * 0.5;

    // ------------------------------------------------------------- cirrus
    // Thin, high, wind-aligned. Restrained on purpose: the reference skies are
    // mostly clean gradient, and clouds here exist to stop the upper sky from
    // being a flat wash, not to become subject matter.
    if (uniforms.cloudAmount > 0.001 && dir.y > 0.0) {
        // Project onto a high plane so bands converge at the horizon.
        let planeY = 1.0 / max(0.06, dir.y);
        var cp = dir.xz * planeY * 0.5 + uniforms.windDir * uniforms.time * 0.004;

        // Stretch across the wind so the streaks run with it.
        let a = atan2(uniforms.windDir.x, uniforms.windDir.y);
        cp = rot2(a) * cp;
        cp.x *= 0.28;

        let n = fbmd(cp, 4, 2.13, 0.52).x;
        var cloud = smoothstep(0.06, 0.34, n);
        // Fade out at the horizon and at the zenith.
        cloud *= smoothstep(0.0, 0.22, dir.y) * (1.0 - smoothstep(0.55, 1.0, dir.y) * 0.45);
        cloud *= uniforms.cloudAmount;

        // Lit from below-ish by a low sun, so the underside catches warmth.
        let sunLit = pow(max(0.0, mu * 0.5 + 0.5), 3.0);
        let cloudCol = mix(vec3f(0.66, 0.58, 0.48), uniforms.sunColor * 1.35, sunLit * 0.75);
        col = mix(col, cloudCol * (0.55 + uniforms.sunIntensity * 0.06), cloud * 0.62);
    }

    fragmentOutputs.color = vec4f(col, 1.0);
}
