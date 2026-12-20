// Shadow-pass vertex shader for the sandworm. Positions arrive in world
// space from the CPU spine bend, so this only applies the light transform.

attribute position: vec3f;

uniform lightViewProjection: mat4x4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    vertexOutputs.position = uniforms.lightViewProjection * vec4f(vertexInputs.position, 1.0);
}
