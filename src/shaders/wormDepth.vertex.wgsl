#include<snowWorm>
attribute position: vec3f;
attribute normal: vec3f;
attribute wormData: vec4f;
uniform lightViewProjection: mat4x4f;
uniform wormCount: f32;
uniform wormTime: f32;
var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;
@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormSkinPoint(wormTex, uniforms.wormCount, uniforms.wormTime, vertexInputs.wormData, vertexInputs.position);
    vertexOutputs.position = uniforms.lightViewProjection * vec4f(world, 1.0);
}
