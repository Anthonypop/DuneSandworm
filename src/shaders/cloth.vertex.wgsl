// The garments: surface reconstructed from the simulated node grid.
//
// `position` carries no position at all. It is `(u, v, panelIndex)`.
// Everything spatial comes out of `sampleCloth`, which is why a coarse
// verlet solve can be drawn as a smooth surface with no visible faceting.
// Panels: robe train, cloak, two sleeves, and the long scarf.
//
// Emits the same varyings as char.vertex.wgsl so both share one fragment
// shader. Colour lives in the fragment palette by material slot. Slot 5 is
// the trim and scarf slot, recoloured spice orange in the palette.

#include<snowCharSkin>

attribute position: vec3f;   // (u, v, panel index)
attribute uv: vec2f;         // weave coordinates
attribute aux: vec2f;        // (material id, baked occlusion)

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
/// Per panel: (first row in the transform texture, cols, rows, unused).
uniform panelParams: array<vec4f, 6>;

var charTex: texture_2d<f32>;
var charTexSampler: sampler;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let pp = uniforms.panelParams[i32(vertexInputs.position.z)];
    let s = sampleCloth(
        charTex, i32(pp.x), i32(pp.y), i32(pp.z),
        vertexInputs.position.x, vertexInputs.position.y
    );

    // A collapsed ring can hand back a zero or NaN normal for a frame.
    // Guard it here so one bad node never blacks out a whole panel.
    var nrm = s.nrm;
    if (!(dot(nrm, nrm) > 1e-6)) {
        nrm = vec3f(0.0, 1.0, 0.0);
    }

    var aux = vertexInputs.aux;
    // Scarf length shading: darken toward the tip along v. The gradient
    // sells the full streaming length from behind, where the rider spends
    // most of the game on camera.
    if (aux.x > 4.5 && aux.x < 5.5) {
        let v = vertexInputs.position.y;
        aux.y *= mix(1.0, 0.68, pow(v, 1.5));
    }

    vertexOutputs.vWorld = s.pos;
    vertexOutputs.vNormal = normalize(nrm);
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vAux = aux;
    vertexOutputs.vViewDist = distance(s.pos, uniforms.cameraPos);
    vertexOutputs.position = uniforms.viewProjection * vec4f(s.pos, 1.0);
}
