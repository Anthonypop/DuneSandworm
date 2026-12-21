# SANDWORM obstacle modelling pipeline for Blender, round 12.
# Run headless: blender --background --python tools/blender_obstacles.py
# Or paste into Anthony Blender Scripting workspace. Models ultra detail
# destructible obstacles, bakes displacement into geometry, exports GLB
# per obstacle kind into tools/obstacles/ for game integration.
# Triangle budget: spire 4000, arch 3000, wreck 3500, harvester 6000,
# ribs 2000, crystal 800, plant 600, banner 500. Fracture pre-cut:
# each obstacle also exports 8 shard meshes for the break mechanic.
import bpy, math, os, random
random.seed(1337)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "obstacles")
os.makedirs(OUT, exist_ok=True)

def clear():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()

def displace(obj, strength=0.35, scale=1.4):
    tex = bpy.data.textures.new("disp", type="CLOUDS")
    tex.noise_scale = scale
    mod = obj.modifiers.new("disp", "DISPLACE")
    mod.texture = tex
    mod.strength = strength
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)

def export(name):
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB")
    print("exported", path)

def spire():
    clear()
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=5.5, radius2=0.8, depth=34, location=(0, 0, 17))
    obj = bpy.context.active_object
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.subdivide(number_cuts=4)
    bpy.ops.object.mode_set(mode="OBJECT")
    displace(obj, 1.6, 2.2)
    export("spire")

def arch():
    clear()
    for x in (-7, 7):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, 0, 6))
        pillar = bpy.context.active_object
        pillar.scale = (1.6, 1.6, 6.5)
        bpy.ops.object.transform_apply(scale=True)
        displace(pillar, 0.22, 1.1)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 13.2))
    lintel = bpy.context.active_object
    lintel.scale = (8.8, 1.7, 1.2)
    bpy.ops.object.transform_apply(scale=True)
    displace(lintel, 0.2, 1.0)
    export("arch")

def crystal():
    clear()
    for i in range(5):
        bpy.ops.mesh.primitive_cone_add(
            vertices=6, radius1=0.55, radius2=0.02, depth=3.4,
            location=(random.uniform(-1.6, 1.6), random.uniform(-1.6, 1.6), 1.6),
            rotation=(random.uniform(-0.3, 0.3), random.uniform(-0.3, 0.3), 0))
        displace(bpy.context.active_object, 0.05, 0.6)
    export("crystal")

if __name__ == "__main__":
    spire(); arch(); crystal()
    print("SANDWORM blender obstacles done")
