"""Build the north-wall shelves. Pass the Kenney Furniture Kit folder after --."""
import sys
from pathlib import Path
import bpy
from mathutils import Vector

source = Path(sys.argv[sys.argv.index('--') + 1])
output = Path(__file__).resolve().parents[1] / 'public/models/library.glb'
parts = {}
for name in ['bookcaseopen', 'books', 'lamproundfloor', 'pottedplant']:
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(source / (name + '.glb')))
    parts[name] = [o for o in bpy.context.scene.objects if o not in before and o.type == 'MESH']

# Batch the shelf and its contents into a single vertex-colored mesh. In Blender,
# positive Y runs toward the rear wall. The front lip sits on the local Y origin.
vertices, faces, colors = [], [], []
def place(name, x, y, z, scale, tint=(1, 1, 1)):
    for obj in parts[name]:
        base = len(vertices)
        for v in obj.data.vertices:
            p = obj.matrix_world @ v.co
            vertices.append(Vector((x, y, z)) + Vector([p[i] * scale[i] for i in range(3)]))
        for face in obj.data.polygons:
            faces.append([base + i for i in face.vertices])
            material = obj.data.materials[face.material_index]
            bsdf = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
            rgb = bsdf.inputs['Base Color'].default_value
            colors.append([rgb[i] * tint[i] for i in range(3)] + [1])

palette = [(1, .76, .56), (.35, .84, 1), (.93, .58, .33), (.55, 1, .78)]
for i in range(3):
    left = (i - 1) * .408 - .2
    place('bookcaseopen', left, 0, 0, (1, 1, 1), (.62, .47, .42))
    for j, level in enumerate([.13, .37, .61]):
        place('books', left+.048, .045, level, (.96, 1.45, 1.7), palette[(i+j) % 4])
        if i == j:
            place('pottedplant', left+.27, .12, level, (.58, .58, .58))
        else:
            place('books', left+.205, .045, level, (.96, 1.45, 1.33), palette[(j+2*i+2) % 4])
for side in [-1, 1]:
    place('lamproundfloor', side*.739-.06, .067, 0, (1.1, 1.1, 1.12))
    place('pottedplant', side*.455, .13, .88, (.95, .95, .95))

mesh = bpy.data.meshes.new("Library")
mesh.from_pydata(vertices, [], faces)
mesh.update()
layer = mesh.color_attributes.new(name='Color', type='BYTE_COLOR', domain='CORNER')
for poly, color in zip(mesh.polygons, colors):
    for i in poly.loop_indices:
        layer.data[i].color = color
shelf = bpy.data.objects.new("Library", mesh)
bpy.context.scene.collection.objects.link(shelf)
bpy.ops.object.select_all(action='DESELECT')
shelf.select_set(True)
bpy.context.view_layer.objects.active = shelf
bpy.ops.export_scene.gltf(filepath=str(output), use_selection=True, export_format='GLB',
                          export_materials='NONE', export_vertex_color='ACTIVE', export_yup=True)
