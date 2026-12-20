// The sandworm body.
//
// Positions arrive in world space. The animation module bends the tube
// along its spine on the CPU and rewrites the position and normal buffers
// every frame, exactly the way the character skinning and the wake spine
// hand this stage finished world geometry. The mesh keeps an identity
// world matrix, so there is no model transform to apply here.
//
// Round 2 adds three small displacements along the vertex normal, all
// scaled by the local body radius in wormData.w so the head moves more
// than the tail and the tail tip stays put:
//
//   segment relief   each ring plate rises toward its rear edge and drops
//                    into the groove at the next plate boundary, matching
//                    the phase the fragment shader bands on. A per-plate
//                    hash and two integer harmonics around the body keep
//                    plates from reading as machined rings. The harmonics
//                    use whole multiples of the angle, so the uv seam
//                    vertices displace identically and the seam stays shut.
//   breathing        a slow travelling swell, head toward tail, about one
//                    percent of the local radius. Driven by wormTime.
//   breach flare     a small extra swell near the head as wormMouthGlow
//                    rises, so the throat opening gains visible effort.
//
// Mouth and teeth vertices keep their CPU positions. The throat shape and
// the tooth seating stay exact, and the mouth work here is data: baked
// occlusion in aux.y deepens with throat depth before it reaches the
// fragment stage, so the funnel interior darkens with depth through the
// ambient term the fragment shader already reads. Groove occlusion for
// the hide rides the same channel. The varying list is unchanged, so the
// fragment interface holds exactly as round 1 shipped it. vWorm.w now
// carries the displaced radius for any fragment use.
//
// Depth and prepass vertex shaders draw the undisplaced tube. Peak
// displacement is about 8 cm at the head ring and about 4 cm along the
// rider section, inside shadow bias tolerance and far inside prepass
// depth tolerance at ride distance. The report carries the numbers and
// the replication snippet if the CEO wants the passes matched exactly.

attribute position: vec3f;   // world position, bent along the spine
attribute normal: vec3f;     // world normal
attribute uv: vec2f;         // x counts ring plates, y runs around the body
attribute aux: vec2f;        // (material id, baked occlusion)
attribute wormData: vec4f;   // (spineT, arc metres, angle radians, radius)

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
/// Seconds, same clock the animation module already keeps. CEO wiring:
/// add "wormTime" to the material uniforms list in worm.js and set it
/// from the module clock in the uniform push. See the round 2 report.
uniform wormTime: f32;
/// Breach glow, already registered and set every frame for the fragment
/// stage. Declared here too, the same way cameraPos serves both stages.
uniform wormMouthGlow: f32;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vWorm: vec4f;
varying vViewDist: f32;

/// Deterministic plate hash, same family as wormGeometry.js hash1.
fn plateHash(n: f32) -> f32 {
    let s = sin(n * 127.1) * 43758.5453;
    return s - floor(s);
}

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let slot = vertexInputs.aux.x;
    let arc = vertexInputs.wormData.y;
    let angle = vertexInputs.wormData.z;
    let radius = max(vertexInputs.wormData.w, 0.0);
    let topness = cos(angle) * 0.5 + 0.5;

    var ao = clamp(vertexInputs.aux.y, 0.0, 1.0);
    var lift = 0.0;

    if (slot < 1.5) {
        // Hide and lip. Relief fades in behind the lip join and fades
        // out where the tube thins toward the tail.
        let phase = fract(vertexInputs.uv.x);
        let ringId = floor(vertexInputs.uv.x);
        let headFade = smoothstep(0.4, 2.4, arc);
        let tailFade = 1.0 - smoothstep(0.88, 0.99, vertexInputs.wormData.x);
        let reliefEnv = headFade * tailFade * select(1.0, 0.45, slot > 0.5);

        // Plate profile: low at the groove, high at the rear edge. The
        // curve mirrors wormPlateRelief in wormGeometry.js so baked
        // geometry and shader relief agree on shape.
        let plate = pow(phase, 1.7) - 0.40;
        let plateVar = (plateHash(ringId * 7.13) - 0.5) * 0.35;
        let wobble = sin(angle * 3.0 + ringId * 2.7) * 0.16
            + sin(angle * 7.0 - arc * 0.8) * 0.07;
        // Relief reads strongest on the flanks and belly. The dorsal
        // ridge under the rider feet moves least.
        let flankWeight = 0.55 + 0.45 * (1.0 - topness);
        let relief = (plate + plateVar * phase + wobble)
            * 0.030 * radius * reliefEnv * flankWeight;
        lift += relief;

        // Groove shading data: the sunken front of each plate carries
        // deeper baked occlusion into the fragment ambient term.
        let groove = clamp(-plate, 0.0, 0.40) / 0.40;
        ao *= 1.0 - 0.22 * groove * reliefEnv;

        // Breathing: a slow swell travelling head toward tail. The
        // envelope keeps the lip still and lets the mid body carry it.
        // Peak motion at the rider section is about 1.3 cm over a
        // roughly seven second cycle, gentle under the feet.
        let breatheEnv = smoothstep(2.0, 9.0, arc)
            * (1.0 - smoothstep(38.0, 54.0, arc));
        let breathe = sin(uniforms.wormTime * 0.9 - arc * 0.35);
        lift += breathe * 0.011 * radius * breatheEnv;

        // Breach flare near the head, tied to the throat glow value.
        let headEnv = 1.0 - smoothstep(4.0, 18.0, arc);
        lift += clamp(uniforms.wormMouthGlow, 0.0, 1.0)
            * 0.008 * radius * headEnv;
    } else {
        // Mouth interior and teeth. Depth runs from the lip plane down
        // the funnel, read from the negative arc the builders bake in.
        // Occlusion deepens with depth here, per vertex, so the darkening
        // interpolates smoothly across the funnel rings and the fragment
        // stage needs no new varying to receive it.
        let depth01 = clamp(-arc / 4.4, 0.0, 1.0);
        if (slot < 2.5) {
            ao *= mix(1.0, 0.32, pow(depth01, 1.4));
        } else {
            // Teeth: roots sit deep and dark, tips keep their pale ramp.
            ao *= mix(1.0, 0.55, depth01);
        }
    }

    let world = vertexInputs.position + vertexInputs.normal * lift;

    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = vertexInputs.normal;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vAux = vec2f(slot, ao);
    vertexOutputs.vWorm = vec4f(
        vertexInputs.wormData.x,
        arc,
        angle,
        radius + lift
    );
    vertexOutputs.vViewDist = distance(world, uniforms.cameraPos);
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
}
