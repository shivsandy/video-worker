"""Render job-local sampled 3D geometry. Frames can be partitioned into ranges."""
import bpy
import json
import math
import os
import sys
from mathutils import Matrix, Vector

manifest, output, engine, width, height, fps, start, end = sys.argv[sys.argv.index("--") + 1:]
width, height, fps, start, end = map(int, (width, height, fps, start, end))
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = {"workbench": "BLENDER_WORKBENCH", "eevee": "BLENDER_EEVEE_NEXT", "cycles": "CYCLES"}[engine]
s.render.resolution_x, s.render.resolution_y = width, height
s.render.resolution_percentage = 100
s.render.fps = fps
s.render.image_settings.file_format = "PNG"
s.render.threads_mode = "FIXED"
s.render.threads = min(6, os.cpu_count() or 2)
s.world = bpy.data.worlds.new("Sky")
s.world.use_nodes = True
s.world.node_tree.nodes["Background"].inputs[0].default_value = (.19, .25, .38, 1)
s.world.node_tree.nodes["Background"].inputs[1].default_value = .65
if engine == "cycles":
    s.cycles.samples = 12
    s.cycles.use_denoising = os.environ.get("BLENDER_DENOISE") == "1"
if engine == "workbench":
    s.display.shading.light = "STUDIO"
    s.display.shading.color_type = "MATERIAL"
    s.display.shading.show_shadows = True
    s.display.shading.show_cavity = True
    s.display.render_aa = "OFF"
s.view_settings.view_transform = "AgX"

def mat(tint):
    if tint not in materials:
        m = bpy.data.materials.new(hex(tint))
        rgba = tuple(((tint >> k & 255) / 255) ** 2.2 for k in (16, 8, 0)) + (1,)
        m.diffuse_color = rgba
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = .68
        materials[tint] = m
    return materials[tint]

materials = {}
meshes = {}
for shape in ("box", "round", "head"):
    if shape == "box":
        bpy.ops.mesh.primitive_cube_add(size=1)
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=.5)
    obj = bpy.context.object
    if shape != "box":
        power = .48 if shape == "head" else .72
        for v in obj.data.vertices:
            v.co = [math.copysign(abs(2*x)**power, x)*.5 for x in v.co]
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
    meshes[shape] = obj.data
    meshes[shape].use_fake_user = True
    bpy.data.objects.remove(obj, do_unlink=True)

def light(name, kind, location, energy, color, size):
    d = bpy.data.lights.new(name, kind)
    o = bpy.data.objects.new(name, d)
    s.collection.objects.link(o)
    o.location = location
    o.rotation_euler = (Vector((0,0,1)) - o.location).to_track_quat("-Z", "Y").to_euler()
    d.energy, d.color = energy, color
    if kind == "AREA": d.size = size
    return d

key = light("Key", "AREA", (3,-4,6), 850, (1,.84,.69), 4)
fill = light("Fill", "AREA", (-4,-3,3), 550, (.62,.8,1), 5)
light("Rim", "AREA", (0,4,4), 1000, (.8,.85,1), 3)
bpy.ops.object.camera_add()
camera = s.camera = bpy.context.object
camera.data.clip_end = 100
camera.data.sensor_fit = "HORIZONTAL"
camera.data.lens = camera.data.sensor_width*1.37
camera.data.dof.use_dof = engine != "workbench"
camera.data.dof.aperture_fstop = 8
pool = []
def convert(v):
    return Vector((v[0],-v[2],v[1]))
def place(i, item):
    x,y,z,w,h,d,tint,*rest = item
    shape = rest[2] if len(rest)>2 and rest[2] in meshes else "box"
    mesh = meshes[shape]
    if i == len(pool):
        o = bpy.data.objects.new("Part",mesh)
        s.collection.objects.link(o)
        pool.append(o)
    o = pool[i]
    if o.data != mesh: o.data = mesh
    if not mesh.materials: mesh.materials.append(mat(tint))
    o.material_slots[0].link = "OBJECT"
    o.material_slots[0].material = mat(tint)
    o.hide_render = False
    o.location = (x/100,-z/100,y/100)
    o.scale = (w/100,d/100,h/100)
    if len(rest)>1 and rest[1]:
        a,b,c = [convert(v) for v in rest[1]]
        o.rotation_euler = Matrix((a,-c,b)).transposed().to_euler()
    else:
        o.rotation_euler = (0,0,rest[0] if rest else 0)

os.makedirs(output,exist_ok=True)
with open(manifest, encoding="utf8") as stream:
    for index,line in enumerate(stream):
        if index<start: continue
        if index>=end: break
        target = os.path.join(output, f"{index:06d}.png")
        if os.path.isfile(target) and os.path.getsize(target)>0: continue
        f = json.loads(line)
        boxes = f["boxes"] + [[0,-3,0,5000,6,5000,0x526c61]]
        for i,box in enumerate(boxes): place(i,box)
        for o in pool[len(boxes):]: o.hide_render = True
        cam = f["camera"]
        angle,pitch,r = cam["angle"],cam["pitch"],cam["d"]/100
        focus = Vector((cam["x"]/100,0,cam["y"]/100))
        offset = Vector((math.sin(angle)*math.cos(pitch),-math.cos(angle)*math.cos(pitch),math.sin(pitch)))
        camera.location = focus + offset*r
        camera.rotation_euler = (-offset).to_track_quat("-Z","Y").to_euler()
        camera.data.dof.focus_distance = r * cam.get("focus", 1)
        camera.data.lens = camera.data.sensor_width*1.37*cam.get("lens", 1)
        camera.data.type = "ORTHO" if cam["ortho"] else "PERSP"
        camera.data.ortho_scale = r/1.37
        key.energy = (370 if f["lighting"]=="night" else 850)*cam.get("light",1)
        fill.energy = 330 if f["lighting"]=="night" else 550
        s.render.filepath = target + ".partial.png"
        bpy.ops.render.render(write_still=True)
        os.replace(s.render.filepath,target)
