// The sandworm body.
//
// Positions arrive in world space. The animation module bends the local tube
// from wormGeometry.js along its spine on the CPU and rewrites the position
// and normal buffers every frame, exactly the way the character skinning and
// the wake spine hand this stage finished world geometry. The mesh keeps an
// identity world matrix, so there is no model transform to apply here.

attribute position: vec3f;   // world position, bent along the spine
attribute normal: vec3f;     // world normal
attribute uv: vec2f;         // x counts ring plates, y runs around the body
attribute aux: vec2f;        // (material id, baked occlusion)
attribute wormData: vec4f;   // (spineT, arc metres, angle radians, radius)

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vWorm: vec4f;
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = vertexInputs.position;

    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = vertexInputs.normal;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vAux = vertexInputs.aux;
    vertexOutputs.vWorm = vertexInputs.wormData;
    vertexOutputs.vViewDist = distance(world, uniforms.cameraPos);
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
}
