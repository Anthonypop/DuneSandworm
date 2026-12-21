#include<snowWorm>
attribute position: vec3f;
attribute normal: vec3f;
attribute wormData: vec4f;
uniform viewProjection: mat4x4f;
uniform wormCount: f32;
uniform wormTime: f32;
var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;
varying vViewZ: f32;
varying vMask: f32;
@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormSkinPoint(wormTex, uniforms.wormCount, uniforms.wormTime, vertexInputs.wormData, vertexInputs.position);
    let clip = uniforms.viewProjection * vec4f(world, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
