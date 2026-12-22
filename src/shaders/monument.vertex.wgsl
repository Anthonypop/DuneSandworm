attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute aux: vec4f;

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;

var propTex: texture_2d<f32>;
var propTexSampler: sampler;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vAux: vec4f;
varying vMonMeta: vec4f;
varying vViewDist: f32;

fn monQrot(q: vec4f, v: vec3f) -> vec3f {
    let t = 2.0 * cross(q.xyz, v);
    return v + q.w * t + cross(q.xyz, t);
}

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    var world = vertexInputs.position;
    var worldN = vertexInputs.normal;
    var effSlot = vertexInputs.aux.x;
    var seedVal = fract(abs(vertexInputs.uv.y) * 17.31 + 0.19);
    var fractureTint = 0.0;
    var tintVar = vertexInputs.uv.y;
    var dynFlag = 0.0;

    if (vertexInputs.uv.x >= 0.0) {
        let col = clamp(i32(vertexInputs.uv.x + 0.5), 0, 63);
        let r0 = textureLoad(propTex, vec2i(col, 0), 0);
        let r1 = textureLoad(propTex, vec2i(col, 1), 0);
        let r2 = textureLoad(propTex, vec2i(col, 2), 0);
        let scl = r0.w;
        if (scl <= 0.0001) {
            world = vec3f(0.0, -1000.0, 0.0);
            worldN = vec3f(0.0, 1.0, 0.0);
        } else {
            world = r0.xyz + monQrot(r1, vertexInputs.position * scl);
            let rotN = monQrot(r1, vertexInputs.normal);
            let nLen = length(rotN);
            worldN = select(vec3f(0.0, 1.0, 0.0), rotN / max(nLen, 1e-8), nLen > 1e-7);
        }
        effSlot = select(vertexInputs.aux.x, r2.x, r2.x >= 0.0);
        seedVal = r2.y;
        fractureTint = r2.z;
        tintVar = r2.w;
        dynFlag = vertexInputs.uv.y;
    }

    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = worldN;
    vertexOutputs.vAux = vec4f(effSlot, vertexInputs.aux.y, vertexInputs.aux.z, vertexInputs.aux.w);
    vertexOutputs.vMonMeta = vec4f(seedVal, fractureTint, tintVar, dynFlag);
    vertexOutputs.vViewDist = length(uniforms.cameraPos - world);
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
}
