// -----------------------------------------------------------------------------
// 3D Spice Blow Beacon — vertex shader.
//
// Drives both the opaque spinning spice crystal + orbiting eclipse rings
// (partKind 0, 1) and the additive volumetric cinnamon-gold spice plume +
// ground blow ring (partKind 2, 3) from a single shader pair.
// -----------------------------------------------------------------------------

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute uv2: vec2f; // x = partKind (0 crystal, 1 ring, 2 plume, 3 groundRing), y = ringIdx/param

uniform viewProjection: mat4x4f;
uniform beaconPos: vec4f;   // xyz = world base on sand, w = time (seconds)
uniform beaconState: vec4f; // x = proximity01, y = burst01, z = rise01, w = scale

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUv: vec2f;
varying vPart: vec2f;

fn rotY(p: vec3f, ang: f32) -> vec3f {
    let c = cos(ang);
    let s = sin(ang);
    return vec3f(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
}

fn rotX(p: vec3f, ang: f32) -> vec3f {
    let c = cos(ang);
    let s = sin(ang);
    return vec3f(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
}

fn rotZ(p: vec3f, ang: f32) -> vec3f {
    let c = cos(ang);
    let s = sin(ang);
    return vec3f(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
}

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let partKind = vertexInputs.uv2.x;
    let subParam = vertexInputs.uv2.y;
    let t = uniforms.beaconPos.w;
    let prox = uniforms.beaconState.x;
    let burst = uniforms.beaconState.y;
    let rise = uniforms.beaconState.z;
    let sc = uniforms.beaconState.w;

    var lp = vertexInputs.position;
    var ln = vertexInputs.normal;

    if (partKind < 0.5) {
        // Part 0: Floating faceted spice crystal core
        let spin = t * (0.95 + prox * 1.4);
        let bob = sin(t * 2.1) * 0.28 + 3.45 * rise;
        let pulse = 1.0 + 0.08 * sin(t * 3.8) + burst * 0.55;
        lp = rotY(lp * (sc * pulse * rise), spin);
        ln = rotY(ln, spin);
        lp.y += bob;
    } else if (partKind < 1.5) {
        // Part 1: Two inclined orbiting solar-eclipse rings around the crystal
        let dirSign = select(1.0, -1.0, subParam > 0.5);
        let tiltX = select(0.52, -0.44, subParam > 0.5);
        let tiltZ = select(0.28, -0.36, subParam > 0.5);
        let angY = t * (0.65 + prox * 1.1) * dirSign + subParam * 1.57;
        let bob = sin(t * 2.1) * 0.28 + 3.45 * rise;
        lp = lp * (sc * rise * (1.0 + burst * 0.45));
        lp = rotY(rotZ(rotX(lp, tiltX), tiltZ), angY);
        ln = rotY(rotZ(rotX(ln, tiltX), tiltZ), angY);
        lp.y += bob;
    } else if (partKind < 2.5) {
        // Part 2: Towering volumetric spice-blow light plume (sways subtly in desert wind)
        let h01 = clamp(vertexInputs.uv.y, 0.0, 1.0);
        let widen = 1.0 + burst * 1.4 + prox * 0.22;
        lp.x *= sc * widen;
        lp.z *= sc * widen;
        lp.y *= rise;
        let sway = h01 * h01 * 1.35;
        lp.x += sin(t * 0.85 + h01 * 3.2) * sway;
        lp.z += cos(t * 0.72 + h01 * 2.7) * sway * 0.7;
    } else {
        // Part 3: Ground spice-blow crater glow & shockwave ring
        let expand = 1.0 + burst * 2.6 + 0.06 * sin(t * 2.6);
        lp.x *= sc * expand;
        lp.z *= sc * expand;
        lp.y += 0.22;
    }

    let world = uniforms.beaconPos.xyz + lp;
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = normalize(ln);
    vertexOutputs.vUv = vertexInputs.uv;
    vertexOutputs.vPart = vec2f(partKind, subParam);
}
