"""Render review poses of a GLB attack clip in Blender Workbench."""

import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector


argv = sys.argv[sys.argv.index("--") + 1 :]
source = Path(argv[0])
clip_name = argv[1]
output = Path(argv[2])
render_sequence = "--sequence" in argv[3:]
output.mkdir(parents=True, exist_ok=True)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(source))
attack = bpy.data.actions.get(clip_name)
assert attack, clip_name
scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.render.resolution_x = 560
scene.render.resolution_y = 560
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = "MATERIAL"
scene.display.shading.show_cavity = True
scene.display.shading.show_shadows = True
scene.display.shading.show_specular_highlight = True
scene.render.film_transparent = False
scene.world.color = (0.08, 0.09, 0.11)

for obj in bpy.data.objects:
    ad = obj.animation_data
    if ad:
        ad.action = None
        for track in ad.nla_tracks:
            track.mute = track.name != clip_name

scene.frame_set(1)
bpy.context.view_layer.update()
corners = []
for obj in bpy.data.objects:
    if obj.type == "MESH":
        corners.extend(obj.matrix_world @ Vector(corner) for corner in obj.bound_box)
assert corners, source
low = Vector(tuple(min(v[i] for v in corners) for i in range(3)))
high = Vector(tuple(max(v[i] for v in corners) for i in range(3)))
center = (low + high) / 2
height = max(0.1, high.z - low.z)
width = max(0.1, high.x - low.x, high.y - low.y)
radius = max(height, width) * 1.6
camera_data = bpy.data.cameras.new("AttackReviewCamera")
camera = bpy.data.objects.new("AttackReviewCamera", camera_data)
scene.collection.objects.link(camera)
camera.location = center + Vector((radius * 1.2, -radius * 1.2, radius * 0.32))
direction = center - camera.location
camera.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
camera_data.type = "ORTHO"
camera_data.ortho_scale = max(height, width) * 1.55
scene.camera = camera

# Imported glTF strips start at frame 1 and use the scene's 24 fps mapping.
fps = scene.render.fps / scene.render.fps_base
for label, seconds in (("start", 0), ("windup", 0.16), ("impact", 0.30),
                       ("recoil", 0.42), ("end", 0.86)):
    exact_frame = 1 + seconds * fps
    whole = math.floor(exact_frame)
    scene.frame_set(whole, subframe=exact_frame - whole)
    scene.render.filepath = str(output / f"{label}.png")
    bpy.ops.render.render(write_still=True)
    print("ATTACK_RENDER", source.name, label, scene.render.filepath)

if render_sequence:
    frames = output / "frames"
    frames.mkdir(exist_ok=True)
    for index in range(24):
        exact_frame = 1 + (0.86 * index / 23) * fps
        whole = math.floor(exact_frame)
        scene.frame_set(whole, subframe=exact_frame - whole)
        scene.render.filepath = str(frames / f"{index:03d}.png")
        bpy.ops.render.render(write_still=True)
    print("ATTACK_SEQUENCE", source.name, len(list(frames.glob("*.png"))))
