// -----------------------------------------------------------------------------
// Patrolling 4-wing Desert Skimmers (Ornithopters) — vertex shader.
//
// Renders 4 patrolling skimmers in 1 single draw call via 4-slot uniform arrays.
// Animates high-frequency dragonfly wingbeats, fore/aft counter-phase, tip flex,
// and dynamic glide dihedral directly in the vertex stage.
// -----------------------------------------------------------------------------

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;    // x = matId (0..3), y = baked BVH AO
attribute uv2: vec2f;   // x = signedWingSpan (-1..+1), y = wingPair (+1 fore, -1 aft, 0 hull)
attribute color: vec4f; // x = skimmerIdx (0..3)

uniform viewProjection: mat4x4f;
uniform skimmerPos: array<vec4f, 4>;   // xyz = world pos, w = scale
uniform skimmerFwd: array<vec4f, 4>;   // xyz = unit forward, w = wingPhase
uniform skimmerRight: array<vec4f, 4>; // xyz = unit right (banked), w = flapAmp
uniform skimmerUp: array<vec4f, 4>;    // xyz = unit up (banked), w = glide01

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vMatAo: vec2f;
varying vWingSpan: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let idx = clamp(i32(vertexInputs.color.x + 0.5), 0, 3);
    let posW = uniforms.skimmerPos[idx];
    let fwdW = uniforms.skimmerFwd[idx];
    let rgtW = uniforms.skimmerRight[idx];
    let upW  = uniforms.skimmerUp[idx];

    let sc = posW.w;
    let wingPhase = fwdW.w;
    let flapAmp = rgtW.w;
    let glide01 = upW.w;

    var lp = vertexInputs.position;
    var ln = vertexInputs.normal;

    let signedSpan = vertexInputs.uv2.x;
    let wingPair = vertexInputs.uv2.y;
    let spanAbs = abs(signedSpan);

    if (spanAbs > 0.001) {
        let sideSign = select(-1.0, 1.0, signedSpan >= 0.0);
        // Fore and aft wings beat slightly out of phase like a dragonfly
        let phase = wingPhase + wingPair * 1.15;
        // High-frequency beat angle + slight upward dihedral when gliding
        let beatAngle = sin(phase) * flapAmp * (1.0 - glide01 * 0.78) + glide01 * 0.10;
        // Tip flex lags slightly behind root stroke for organic stiffness
        let tipLag = cos(phase) * flapAmp * 0.18 * spanAbs * (1.0 - glide01 * 0.8);
        let ang = (beatAngle + tipLag) * sideSign;

        // Rotate wing point around wing root hinge at x = sideSign * 0.85, y = 0.35
        let rootX = sideSign * 0.85;
        let rootY = 0.35;
        let rx = lp.x - rootX;
        let ry = lp.y - rootY;
        let ca = cos(ang);
        let sa = sin(ang);
        lp.x = rootX + rx * ca - ry * sa;
        lp.y = rootY + rx * sa + ry * ca;

        // Subtle wing sweep-back during high-speed glide
        lp.z -= glide01 * spanAbs * 1.15;

        // Rotate normal with wing stroke
        let nx = ln.x * ca - ln.y * sa;
        let ny = ln.x * sa + ln.y * ca;
        ln.x = nx;
        ln.y = ny;
    }

    let fwd = fwdW.xyz;
    let rgt = rgtW.xyz;
    let up  = upW.xyz;

    let world = posW.xyz + (rgt * lp.x + up * lp.y + fwd * lp.z) * sc;
    let worldN = normalize(rgt * ln.x + up * ln.y + fwd * ln.z);

    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = worldN;
    vertexOutputs.vMatAo = vertexInputs.uv;
    vertexOutputs.vWingSpan = spanAbs;
}
