#include<snowProps>
attribute position: vec3f;
attribute uv: vec2f;
attribute aux: vec4f;
uniform viewProjection: mat4x4f;
uniform propsTime: f32;
var propTex: texture_2d<f32>;
var propTexSampler: sampler;
varying vViewZ: f32;
varying vMask: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let col = clamp(i32(vertexInputs.uv.x + 0.5), 0, 255);
    let world = propTransformPoint(
        propTex, col, uniforms.propsTime, vertexInputs.position, vertexInputs.aux
    );
    let clip = uniforms.viewProjection * vec4f(world, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
