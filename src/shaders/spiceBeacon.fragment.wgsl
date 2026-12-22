// -----------------------------------------------------------------------------
// 3D Spice Blow Beacon — fragment shader.
//
// Calibrated for frozen exposure 0.105 + AGX tonemapper:
// - Part 0: Glowing molten cinnamon-gold crystal core with hard facet specular.
// - Part 1: Brushed imperial bronze / teal-rimmed solar-eclipse rings.
// - Part 2: Additive volumetric swirling spice-blow pillar (soft grazing fade).
// - Part 3: Additive ground spice aura + collection shockwave ring.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUv: vec2f;
varying vPart: vec2f;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform beaconPos: vec4f;   // xyz = world base, w = time
uniform beaconState: vec4f; // x = proximity01, y = burst01, z = rise01, w = scale

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    // Uniform control flow: screen-space derivatives MUST be computed at top level in WGSL.
    let dx = dpdx(world);
    let dy = dpdy(world);

    let partKind = input.vPart.x;
    let subParam = input.vPart.y;
    let toCam = uniforms.cameraPos - world;
    let viewDist = max(length(toCam), 0.001);
    let V = toCam / viewDist;
    let L = uniforms.sunDir;
    let sun = uniforms.sunRadiance;
    let t = uniforms.beaconPos.w;
    let prox = uniforms.beaconState.x;
    let burst = uniforms.beaconState.y;
    let rise = uniforms.beaconState.z;

    var outColor = vec4f(0.0, 0.0, 0.0, 1.0);

    if (partKind < 1.5) {
        // Opaque crystal core (0) and orbiting solar-eclipse rings (1)
        var N = normalize(input.vNormal);
        if (partKind < 0.5) {
            let fnGeo = cross(dx, dy);
            if (dot(fnGeo, fnGeo) > 1e-8) {
                N = normalize(fnGeo);
            }
        }
        if (dot(N, V) < 0.0) { N = -N; }

        let NdotV = clamp(dot(N, V), 0.001, 1.0);
        let NdotL = max(dot(N, L), 0.0);
        let Hraw = V + L;
        let H = Hraw / max(length(Hraw), 0.0001);
        let NdotH = max(dot(N, H), 0.0);
        let fres = pow(max(1.0 - NdotV, 0.0001), 3.0);

        var col = vec3f(0.0);
        if (partKind < 0.5) {
            let deepSpice = vec3f(1.0, 0.34, 0.04);
            let hotGold = vec3f(1.0, 0.78, 0.32);
            let pulse = 0.85 + 0.15 * sin(t * 3.4 + input.vUv.y * 6.28);
            let spec = pow(max(NdotH, 0.0001), 48.0) * 1.4;
            let refl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(reflect(-V, N)), 0.8).rgb;
            col = deepSpice * (4.8 + prox * 3.2 + burst * 8.0) * pulse
                + hotGold * (fres * (6.2 + prox * 4.5) + spec * 5.0)
                + sun * deepSpice * (0.25 * NdotL)
                + refl * (0.35 * fres);
        } else {
            let ringCol = select(vec3f(1.0, 0.72, 0.28), vec3f(0.28, 0.76, 0.84), subParam > 0.5);
            let spec = pow(max(NdotH, 0.0001), 28.0);
            col = ringCol * (2.6 + fres * 4.5 + prox * 2.2 + burst * 5.0)
                + sun * ringCol * (0.28 * NdotL + 0.6 * spec);
        }

        col = applyAerial(
            col, uniforms.cameraPos, world, -V, L,
            skyLUT, skyLUTSampler, sun,
            uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
            uniforms.aerialStrength * 0.65
        );
        outColor = vec4f(col, 1.0);
    } else if (partKind < 2.5) {
        // Part 2: Additive volumetric swirling spice-blow pillar
        let N = normalize(input.vNormal);
        let facing = abs(dot(N, V));
        let edgeSoft = pow(clamp(facing, 0.0001, 1.0), 1.65);

        let h01 = clamp(input.vUv.y, 0.0, 1.0);
        let uAng = input.vUv.x;

        let sw1 = noise2(vec2f(uAng * 5.0 - t * 0.32 + h01 * 1.6, h01 * 4.2 - t * 1.15)) * 0.5 + 0.5;
        let sw2 = noise2(vec2f(uAng * 11.0 + t * 0.48 - h01 * 2.4, h01 * 8.5 - t * 1.95)) * 0.5 + 0.5;
        let ribbon = smoothstep(0.18, 0.92, sw1 * 0.65 + sw2 * 0.45);

        let vFade = smoothstep(0.0, 0.10, h01) * pow(max(1.0 - h01, 0.0001), 1.55);
        let distBoost = mix(0.68, 1.45, smoothstep(14.0, 140.0, viewDist));
        let alpha = edgeSoft * vFade * (0.30 + 0.70 * ribbon) * rise * distBoost;

        let baseCol = mix(vec3f(1.0, 0.32, 0.04), vec3f(1.0, 0.74, 0.26), smoothstep(0.0, 0.75, h01) * 0.65 + sw2 * 0.35);
        let inten = (4.6 + prox * 2.6 + burst * 6.5) * alpha;
        outColor = vec4f(baseCol * inten, clamp(alpha, 0.0, 1.0));
    } else {
        // Part 3: Additive ground spice-blow crater aura + expanding shockwave ring
        let rad01 = clamp(input.vUv.y, 0.0, 1.0);
        let ang = input.vUv.x * 6.28318530718;
        let dr = (rad01 - (0.68 + burst * 0.22)) * 7.5;
        let ringBand = exp(-(dr * dr));
        let innerGlow = pow(max(1.0 - rad01, 0.0001), 2.2) * 0.55;
        let shimmer = 0.78 + 0.22 * sin(ang * 6.0 - t * 2.2);
        let edgeOut = smoothstep(1.0, 0.84, rad01);
        let mask = (ringBand * shimmer + innerGlow) * edgeOut * rise;

        let gCol = mix(vec3f(1.0, 0.42, 0.06), vec3f(1.0, 0.82, 0.38), ringBand);
        let gInten = (3.4 + prox * 2.4 + burst * 8.5) * mask;
        outColor = vec4f(gCol * gInten, clamp(mask, 0.0, 1.0));
    }

    fragmentOutputs.color = outColor;
}
