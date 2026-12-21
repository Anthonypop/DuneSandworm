attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute aux: vec2f;
uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vViewDist: f32;
@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = vertexInputs.position;
    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = vertexInputs.normal;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vAux = vertexInputs.aux;
    vertexOutputs.vViewDist = length(uniforms.cameraPos - world);
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
}
