"""Render a voxel-frame.cjs snapshot using headless Blender Cycles on CPU."""
import json
import math
import sys

import bpy
from mathutils import Matrix, Vector

source, output = sys.argv[sys.argv.index("--") + 1:]
with open(source, encoding="utf8") as stream:
    frame = json.load(stream)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 4
scene.cycles.use_denoising = False
scene.render.resolution_x = 360
scene.render.resolution_y = 640
scene.render.resolution_percentage = 100
scene.world = bpy.data.worlds.new("Sky")
scene.world.color = (0.35, 0.54, 0.84)
colors = {}
for x, y, z, w, h, d, tint, *rotation in frame["boxes"] + [[0, -3, 0, 5000, 6, 5000, 0x56617a]]:
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -z, y))
    obj = bpy.context.object
    obj.scale = (w, d, h)
    if len(rotation) > 1:
        a, b, c = rotation[1]
        convert = lambda v: Vector((v[0], -v[2], v[1]))
        obj.rotation_euler = Matrix((convert(a), -convert(c), convert(b))).transposed().to_euler()
    else:
        obj.rotation_euler.z = rotation[0] if rotation else 0
    if tint not in colors:
        mat = bpy.data.materials.new(hex(tint))
        mat.diffuse_color = [((tint >> shift & 255) / 255) ** 2.2 for shift in (16, 8, 0)] + [1]
        colors[tint] = mat
    obj.data.materials.append(colors[tint])
cam = frame["camera"]
angle, pitch, radius = cam["angle"], cam["pitch"], cam["d"]
target = Vector((cam["x"], 0, cam["y"]))
offset = Vector((math.sin(angle) * math.cos(pitch), -math.cos(angle) * math.cos(pitch), math.sin(pitch)))
bpy.ops.object.camera_add(location=target + offset * radius)
camera = scene.camera = bpy.context.object
camera.rotation_euler = (-offset).to_track_quat("-Z", "Y").to_euler()
camera.data.clip_end = 5000
camera.data.sensor_fit = "HORIZONTAL"
camera.data.lens = camera.data.sensor_width * 1.37
if cam["ortho"]:
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = radius / 1.37
bpy.ops.object.light_add(type="SUN", rotation=(0.7, -0.5, -0.3))
bpy.context.object.data.energy = 3
scene.render.filepath = output
bpy.ops.render.render(write_still=True)
