"""Render job-local sampled 3D geometry. Frames can be partitioned into ranges."""
import bpy
import json
import math
import os
import sys
from mathutils import Matrix, Vector

manifest, output, engine, width, height, fps, start, end = sys.argv[sys.argv.index("--") + 1:]
width, height, fps, start, end = map(int, (width, height, fps, start, end))
with open(os.path.join(output, "settings.json")) as config:
    settings = json.load(config)
advanced = settings["materials"]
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
    s.cycles.samples = settings["samples"]
    s.cycles.max_bounces = 5 if settings["samples"] <= 4 else 8
    s.cycles.use_adaptive_sampling = True
    s.cycles.use_denoising = settings["denoise"]
if engine == "workbench":
    s.display.shading.light = "STUDIO"
    s.display.shading.color_type = "MATERIAL"
    s.display.shading.show_shadows = True
    s.display.shading.show_cavity = True
    s.display.render_aa = "OFF"
s.view_settings.view_transform = "AgX"

def mat(tint, role="solid"):
    key = (tint, role)
    if key not in materials:
        m = bpy.data.materials.new(hex(tint))
        rgba = tuple(((tint >> k & 255) / 255) ** 2.2 for k in (16, 8, 0)) + (1,)
        m.diffuse_color = rgba
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = .68
        if advanced:
            nodes, links = m.node_tree.nodes, m.node_tree.links
            if role == "skin":
                bsdf.inputs["Subsurface Weight"].default_value = .12
                bsdf.inputs["Roughness"].default_value = .46
            elif role == "water":
                bsdf.inputs["Roughness"].default_value = .16
                bsdf.inputs["Metallic"].default_value = .28
                bsdf.inputs["IOR"].default_value = 1.333
            elif role == "fabric":
                bsdf.inputs["Sheen Weight"].default_value = .23
            if role in ("terrain", "fabric", "hair", "water"):
                noise = nodes.new("ShaderNodeTexNoise")
                noise.inputs["Scale"].default_value = {"terrain": 5, "fabric": 95, "hair": 25, "water": 8}[role]
                noise.inputs["Detail"].default_value = 3
                bump = nodes.new("ShaderNodeBump")
                bump.inputs["Strength"].default_value = .25
                bump.inputs["Distance"].default_value = .025
                links.new(noise.outputs["Fac"], bump.inputs["Height"])
                links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
                if role == "terrain":
                    ramp = nodes.new("ShaderNodeValToRGB")
                    ramp.color_ramp.elements[0].color = tuple(v*.55 for v in rgba[:3])+(1,)
                    ramp.color_ramp.elements[1].color = tuple(min(1,v*1.45) for v in rgba[:3])+(1,)
                    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
                    links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
        materials[key] = m
    return materials[key]

materials = {}
meshes = {}
for shape in ("box", "round", "head"):
    if shape == "box":
        bpy.ops.mesh.primitive_cube_add(size=1)
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=settings["detail"], ring_count=max(10,settings["detail"]//2), radius=.5)
    obj = bpy.context.object
    if shape != "box":
        power = .48 if shape == "head" else .72
        for v in obj.data.vertices:
            v.co = [math.copysign(abs(2*x)**power, x)*.5 for x in v.co]
            if advanced and shape == "head":
                v.co.x *= 1-.23*max(0,-2*v.co.z)**2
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
camera.data.dof.aperture_fstop = settings["aperture"]
pool = []
if settings["fog"] > 0:
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0,0,4))
    atmosphere = bpy.context.object
    atmosphere.scale = (28,28,10)
    fog = bpy.data.materials.new("Atmospheric scattering")
    fog.use_nodes = True
    nodes = fog.node_tree.nodes
    nodes.clear()
    volume = nodes.new("ShaderNodeVolumeScatter")
    volume.inputs["Density"].default_value = settings["fog"]
    volume.inputs["Anisotropy"].default_value = .2
    fog.node_tree.links.new(volume.outputs["Volume"], nodes.new("ShaderNodeOutputMaterial").inputs["Volume"])
    atmosphere.data.materials.append(fog)

def convert(v):
    return Vector((v[0],-v[2],v[1]))
def place(i, item, role="solid"):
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
    o.material_slots[0].material = mat(tint,role)
    o.hide_render = False
    o.location = (x/100,-z/100,y/100)
    o.scale = (w/100,d/100,h/100)
    if len(rest)>1 and rest[1]:
        a,b,c = [convert(v) for v in rest[1]]
        o.rotation_euler = Matrix((a,-c,b)).transposed().to_euler()
    else:
        o.rotation_euler = (0,0,rest[0] if rest else 0)

# Deep-water gravity waves sampled at absolute time for independent workers.
cloth_pool = []
def garments(items):
    for index, item in enumerate(items):
        coords = [convert(p)/100 for p in item["vertices"]]
        if index == len(cloth_pool):
            grid = bpy.data.meshes.new("Woven cape")
            faces = [(i,i+1,i+10,i+9) for i in range(108) if i%9 != 8]
            grid.from_pydata(coords,[],faces)
            for face in grid.polygons: face.use_smooth = True
            grid.materials.append(mat(item["tint"],"fabric"))
            cape = bpy.data.objects.new("Cape",grid)
            s.collection.objects.link(cape)
            cape.modifiers.new("Hem","SOLIDIFY").thickness = .004
            cloth_pool.append(cape)
        cape = cloth_pool[index]
        cape.hide_render = False
        cape.data.materials[0] = mat(item["tint"],"fabric")
        for v,p in zip(cape.data.vertices,coords): v.co = p
        cape.data.update()
    for cape in cloth_pool[len(items):]: cape.hide_render = True

def water_surface(t,ripples):
    if "waves" not in meshes:
        bpy.ops.mesh.primitive_grid_add(x_subdivisions=160,y_subdivisions=160,size=1)
        grid = bpy.context.object
        meshes["waves"] = grid.data
        grid.data.use_fake_user = True
        for face in grid.data.polygons: face.use_smooth = True
        bpy.data.objects.remove(grid,do_unlink=True)
    grid = meshes["waves"]
    for vertex in grid.vertices:
        x,y = vertex.co.x*50,vertex.co.y*50
        vertex.co.z = sum(a*math.sin(k*(x*math.cos(theta)+y*math.sin(theta))-math.sqrt(9.81*k)*t)
                          for a,k,theta in ((.034,2.1,.3),(.017,3.8,1.4),(.009,5.2,-.7)))
        if ripples and abs(x)<10 and abs(y)<10:
            u,v = (x+10)*3.2,(y+10)*3.2
            i,j = int(u),int(v)
            a,b = u-i,v-j
            n = i+65*j
            vertex.co.z += ((1-b)*((1-a)*ripples[n]+a*ripples[n+1])+b*((1-a)*ripples[n+65]+a*ripples[n+66]))/10000
    grid.update()

os.makedirs(output,exist_ok=True)
with open(manifest, encoding="utf8") as stream:
    for index,line in enumerate(stream):
        if index<start: continue
        if index>=end: break
        target = os.path.join(output, f"{index:06d}.png")
        if os.path.isfile(target) and os.path.getsize(target)>0: continue
        f = json.loads(line)
        garments(f.get("fabric",[]))
        water = f["location"] in ("river","waterfall","beach") and advanced
        boxes = f["boxes"] + [[0,-3,0,5000,6,5000,0x526c61 if not water else 0x286a83]]
        if water:
            water_surface((index+settings.get("frame_offset",0))/fps,f.get("ripples"))
            boxes[-1] = [0,-2,0,5000,100,5000,0x286a83,0,None,"waves"]
        for i,box in enumerate(boxes):
            role = "terrain" if i < f["baseCount"] or i == len(boxes)-1 else "fabric"
            if i == len(boxes)-1 and water: role = "water"
            if i >= f["baseCount"] and len(box)>9 and box[9]=="head": role = "skin"
            if len(box)>10: role = box[10]
            place(i,box,role)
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
