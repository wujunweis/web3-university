"""Rebuild the local study hall with Blender 5. See docs/classroom.md."""
from pathlib import Path
from math import sin, cos, tau, hypot
from functools import lru_cache
import json
import random
import bpy
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rng = random.Random(22)
# Draw in map space. Z points toward the doors, H is height. In Blender Z is up.
bounds = [[-32.6,1.4,32.6,28.9],[-19.35,-4,19.35,1.4],[-18.4,28.9,18.4,34.2]]
obstacles, zones = [], []
ink = "473039"
wood = "814b37"
steel = "657281"
cream = "d4e2ff"
cedar = "cb915f"
material = bpy.data.materials.new("Hand shaded • sRGB")
material.use_nodes = True
nodes = material.node_tree.nodes
vertex = nodes.new('ShaderNodeVertexColor')
vertex.layer_name = "Color"
emit = nodes.new("ShaderNodeEmission")
material.node_tree.links.new(vertex.outputs[0],emit.inputs[0])
material.node_tree.links.new(emit.outputs[0],nodes.get("Material Output").inputs[0])

@lru_cache(None)
def rgb(hexcolor):
    return tuple(int(hexcolor[i:i+2],16) for i in (0,2,4))

def shade(c, f):
    return ''.join('%02x' % min(255,round(k*f)) for k in rgb(c))

# Meshes stay grouped by fixture in the .blend. Colors include directional
# shading, edge highlights and contact shadows for inexpensive unlit rendering.
verts, colors, faces, lookup = [], [], [], {}
def face(points, c):
    indices = []
    for x,z,h in points:
        key = (round(x,5),round(-z,5),round(h,5),c)
        if key not in lookup:
            lookup[key] = len(verts)
            verts.append(key[:3])
            colors.append(c)
        indices.append(lookup[key])
    if len(set(indices))>=3:
        faces.append(tuple(reversed(indices)))

def group(name):
    global collection
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)

def flush(name, x=0, z=0):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(a-x,b+z,h) for a,b,h in verts], [], faces)
    mesh.update()
    color = mesh.color_attributes.new(name="Color",type="BYTE_COLOR",domain="POINT")
    for attr,c in zip(color.data,colors):
        attr.color_srgb = tuple(k/255 for k in rgb(c))+(1,)
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name,mesh)
    collection.objects.link(obj)
    obj.location = x,-z,0
    verts.clear()
    colors.clear()
    faces.clear()
    lookup.clear()

def prism(poly, low, high, c):
    face([(x,z,high) for x,z in poly],c)
    if high<=low:
        return
    face([(x,z,low) for x,z in reversed(poly)],shade(c,.53))
    for i,(x,z) in enumerate(poly):
        a,b = poly[(i+1)%len(poly)]
        fac = .72 + .13*(b-z-a+x)/max(.001,hypot(b-z,a-x))
        face([(x,z,low),(a,b,low),(a,b,high),(x,z,high)],shade(c,fac))

def box(x,z,w,d,low,high,c,cut=0):
    a,b=w/2,d/2
    r=min(a*.9,b*.9,cut)
    pts = [(-a,-b),(a,-b),(a,b),(-a,b)] if not cut else [
        (-a+r,-b),(a-r,-b),(a,-b+r),(a,b-r),(a-r,b),(-a+r,b),(-a,b-r),(-a,-b+r)]
    prism([(x+i,z+j) for i,j in pts],low,high,c)

def oval(x,z,w,d,low,high,c,n=24):
    prism([(x+w*cos(tau*i/n)/2,z+d*sin(tau*i/n)/2) for i in range(n)],low,high,c)

def stroke(x,z,a,b,width,h,c):
    f=width/(2*max(.0001,hypot(a-x,b-z)))
    u,v=(z-b)*f,(a-x)*f
    prism([(x-u,z-v),(a-u,b-v),(a+u,b+v),(x+u,z+v)],h,h,c)

def fixture(x,z,w,d,title=None,pad=1.5):
    obstacles.append([x,z,w,d])
    if title:
        zones.append(dict(name=title,x=x,z=z,width=round(w+pad,2),depth=round(d+pad,2)))

group("01   Maple floor and signage")
for i,(x,z,u,v) in enumerate(bounds):
    box((x+u)/2,(z+v)/2,u-x,v-z,-.56,-.01,"ad734f")
    # Plank seams and small differences between neighboring boards.
    rows=round((v-z)*4.6)
    step=(v-z)/rows
    for j in range(rows):
        zz=z+(j+.5)*step
        c=rng.choice(["ca905d","ca905e","c98f5d","ca905d","cb915e"])
        box((x+u)/2,zz,u-x,step-.006,0,0,c)
        for k in range(3):
            xx=rng.uniform(x+1,u-1)
            box(xx,zz,rng.uniform(.15,1.2),.014,.003,.003,shade(c,.965))
    flush("Maple boards %d"%(i+1))
for x,z,d in [(-28.2,6.6,10.4),(28.2,6.6,10.4),(-6.6,13.15,12.45),(6.6,13.15,12.45)]:
    for i in range(round(d/.2)):
        box(x,z-d/2+i*.2,7.9,.034,.005,.005,"bc8254")
for x in (-13.2,0,13.2):
    for z in (8.85,17.65):
        for i in range(4):
            a,b=x+(.42 if i%2==0 else -.42),z+(i-1.5)*.88
            for dz,w,c,h in ((.04,.16,"b9a9aa",.009),(0,.13,"d9ddf0",.013)):
                stroke(a,b+.38,a,b-.24,w*1.9,h,c)
                for s in (-1,1):
                    stroke(a+s*.31,b+.03+dz,a-s*.04,b-.34+dz,w*1.8,h,c)
for s in (-1,1):
    for dx,dz in [(0,0),(0,.88),(.9,.88),(.9,1.76)]:
        x,z=s*(18.85+dx),2.7+dz
        stroke(x-.2*s,z-.2,x+.24*s,z+.24,.29,.01,cream)
        stroke(x-.3*s,z-.2,x+.16*s,z-.2,.19,.01,cream)
        stroke(x-.2*s,z-.26,x-.2*s,z+.19,.19,.01,cream)
flush("Inlaid route arrows and floor grain")

group("02   Perimeter and numbered exits")
def wall(x,z,w,d):
    box(x,z,w,d,-.56,1.03,"73bfd5")
    box(x,z,w+.03,d+.03,.94,1.06,"baccf0")
    box(x,z,w,d,1.05,1.11,"c4d6f8")
for s in (-1,1):
    wall(s*33,15.14,.8,28.36)
    wall(s*26.2,1.03,13.3,.75)
    wall(s*19.75,-1.65,.81,5.48)
    wall(s*18.82,31.75,.84,5.72)
    wall(s*25.9,29.32,14.22,.84)
    wall(s*11.6,-4.38,15.5,.76)
    for x,z in [(27.2,1.43),(15.8,-3.97)]:
        box(s*x,z,2,.2,0,1.16,ink)
        for k in range(6):
            box(s*x,z+.11*k,1.83,.12,0,1.12-k*.18,"a56142")
    for z in (8.5,18.1):
        box(s*32.43,z,.34,3.1,0,.8,"4286a0")
wall(0,34.62,36.8,.84)
wall(0,-4.38,7.7,.76)
flush("Teal parapet with periwinkle coping")
# Raised pixel numerals, legible even in the overhead camera.
digits = ["111101101101111","010110010010111","111001111100111","111001111001111",
          "101101111001001","111100111001111","111100111101111","111001010010010",
          "111101111101111","111101111001111"]
for n,x in enumerate([-29,-21.1,-14.1,-9.7,-2.65,2.65,9.7,14.1,21.1,29],1):
    z=34.6 if abs(x)<18 else 29.3
    box(x,z,2.18,1.34,-.2,1.14,"92a1bb")
    box(x,z,2,1.22,-.2,1.17,"171521")
    box(x,z+.05,1.14,.87,1.17,1.19,"d6def6")
    for offset,digit in enumerate(str(n)):
        for k,bit in enumerate(digits[int(digit)]):
            if bit=="1":
                box(x+(offset-(len(str(n))-1)/2)*.51+(k%3-1)*.126,z+.05+(k//3-2)*.13,.131,.134,1.19,1.205,"27243a")
    flush("Door %02d"%n,x,z)

group("03   Reading tables, couches and rugs")
def seat(x,z,sx,sz,width,depth,c):
    def part(offset,w,d,l,h,col,r=0):
        box(x+sx*offset,z+sz*offset,w if not sx else d,d if not sx else w,l,h,col,r)
    part(0,width+.05,depth+.05,.08,.36,ink,.12)
    part(0,width,depth,.27,.56,shade(c,.68),.12)
    part(-.04,width-.13,depth-.15,.55,.61,c,.12)
    part(depth*.4,width,.22,.36,.85,ink,.1)
    part(depth*.4,width-.13,.17,.84,.91,shade(c,.84),.07)
    part(depth*.4,width-.3,.055,.91,.93,shade(c,1.11))
    for s in (-1,1):
        box(x+s*sz*(width/2-.07),z+s*sx*(width/2-.07),.18 if not sx else depth*.8,
            .18 if not sz else depth*.8,.42,.66,shade(c,.75),.05)

def table(x,z,w,d):
    for a in (-1,1):
        for b in (-1,1):
            box(x+a*(w/2-.19),z+b*(d/2-.18),.14,.14,.02,.83,"542e25")
    box(x,z,w+.1,d+.1,.69,.86,ink,.04)
    box(x,z,w,d,.84,.94,"985f40")
    box(x,z,w-.11,d-.12,.94,.95,wood)
    for i in range(3):
        box(x,z+(i-1)*d/4,w-.12,.008,.955,.955,"7b4436")

for s in (-1,1):
    x=s*17.6
    for z in (8.32,16.28):
        oval(x,z,3.58,4.35,.018,.018,"b37a54")
        table(x,z,1.93,2.63)
        for a in (-1,1):
            for b in (-1,0,1):
                seat(x+a*1.33,z+b*.88,a,0,.56,.52,"d99460")
        fixture(x,z,3.15,2.87,"Seminar table",1.75)
        flush("Six seat seminar table",x,z)
    x,z=s*6.6,15.36
    for j,(size,col) in enumerate([(4.6,"ae734d"),(4.4,"d69e74"),(4.19,"543d50"),(3.49,"ae5d4e"),(3.2,"e3b57f"),(3.04,"d59978")]):
        box(x,z,size,size,.016+j*.007,.022+j*.007,col)
    for a in (-1,1):
        for b in (-1,1):
            stroke(x+a*.89,z+b*1.48,x+a*1.48,z+b*.9,.065,.058,"83503d")
            stroke(x+a*1.23,z+b*1.3,x+a*1.42,z+b*1.36,.088,.06,"68733c")
            for j,c in enumerate(["99505a","86834a","e4c878"]):
                oval(x+a*(1.28-j*.15),z+b*1.22,.21,.3,.061,.061,c,6)
            for j in range(7):
                box(x+a*1.92,z+(j-3)*.58,.08,.09,.061,.061,"88695b")
    oval(x,z,2.54,2.21,.064,.064,"aa6751")
    oval(x,z,.53,.53,.07,.84,"5b3129")
    oval(x,z,2.69,2.28,.73,.87,ink,32)
    oval(x,z,2.53,2.12,.87,.95,wood,32)
    for a in (-1,1):
        seat(x+a*.45*s,z+a*1.72,0,a,1.9,.77,cream)
        seat(x+a*1.72,z-a*.45*s,a,0,1.4,.74,cream)
    fixture(x,z,4.09,4.1,"Round table",1.6)
    flush("Round table • floral rug",x,z)

for x,z,c,count,w in [(-25.5,17.17,"5678e5",2,1.7),(-25.5,22,"279460",4,1.92),
                     (25.5,17.17,cream,2,1.7),(25.5,22,"5678e5",4,1.92),
                     (-11.88,23.34,"527dff",4,1.17),(11.88,23.34,"288956",4,1.17),(0,22.52,cream,2,1.7)]:
    oval(x,z,w*1.38+1.05,w*1.11+.82,.012,.012,"b07951")
    table(x,z,w,w if count==4 else .9)
    for s in (-1,1):
        seat(x,z+s*((w if count==4 else .9)/2+.44),0,s,w,.76,c)
        if count==4:
            seat(x+s*(w/2+.44),z,s,0,w,.76,c)
    if w<1.5:
        oval(x,z,.73,.73,.96,.99,"623624")
    fixture(x,z,w+1.58 if count==4 else w,(w if count==4 else .9)+1.55,"Study booth",1.6)
    flush("Study booth",x,z)


group("04   Interactive guide kiosks")
for x,z,count in [(-21.55,1.8,3),(21.55,1.8,3),(-7.04,7.84,6),(7.04,7.84,6),
                  (-11.87,28,3),(0,28,4),(11.87,28,3)]:
    for i in range(count):
        a=x+.88*(i-(count-1)/2)
        violet=abs(i-(count-1)/2)<1
        edge="c878e8" if violet else "51c3cb"
        screen="f5dfff" if violet else "d1fcff"
        box(a,z,.875,1.44,0,1.06,"403041",.04)
        box(a,z-.05,.765,1.17,1.06,1.12,edge)
        box(a,z-.03,.628,1,1.12,1.14,screen)
        oval(a,z-.15,.43,.5,1.14,1.15,edge,12)
        box(a,z-.11,.09,.19,1.15,1.16,screen)
        box(a,z-.28,.09,.08,1.15,1.16,screen)
        box(a,z+.44,.72,.12,1.15,1.17,edge)
        box(a,z+1.33,.81,.82,.009,.009,"cb8276" if violet else "b4a572")
    fixture(x,z,count*.88,1.43,"Guide kiosk",2.1)
    flush("Guide panels",x,z)

group("05   Fountain square")
def tiles(x,z,w,d):
    box(x,z,w,d,.01,.055,"6c7277")
    a,b=round(w/.44),round(d/.44)
    for i in range(a):
        for j in range(b):
            box(x-w/2+w*(i+.5)/a,z-d/2+d*(j+.5)/b,w/a-.028,d/b-.028,.062,.062,
                rng.choice(["97a4ac","a0aeb4","97a6af","a0adb0","9cabb3"]))
    for s in (-1,1):
        box(x+s*(w/2-.08),z,.12,d,.055,.08,"acb9c3")
        box(x,z+s*(d/2-.08),w,.12,.055,.08,"a5b1b8")

def jet(x,z,base=0):
    for d,bot,top,col in [(1.53,.07,.19,steel),(1.41,.19,.33,"bfcfdf"),(1.25,.33,.36,"ebebfc"),
                          (1.12,.36,.38,"63bfeb"),(.35,.39,.79,steel),(.8,.77,.88,"88b0c5"),
                          (.7,.88,.96,cream),(.57,.96,.98,"54a7df"),(.19,.98,1.25,steel),
                          (.32,1.25,1.31,"cff3ff"),(.18,1.31,1.43,"77d8ee")]:
        oval(x,z,d,d,base+bot,base+top,col,16)
    for k in range(6):
        a=k*tau/6
        for j in range(5):
            r=.055+.092*j
            h=base+1.35-.055*j*j
            box(x+r*cos(a),z+r*sin(a),.07,.07,h-.085,h+.07,"ecffff" if j%2 else "72cfee")

tiles(0,.22,10.03,7.47)
for w,d,h1,h2,c in [(7.53,5.94,.06,.18,"586879"),(7.32,5.76,.17,.36,"b6cae8"),
                     (7.12,5.58,.36,.41,"d3e7fc"),(6.67,5.12,.41,.419,"50abd7"),
                     (6.48,4.94,.42,.43,"66c1e8")]:
    oval(0,.14,w,d,h1,h2,c,48)
for s in (-1,1):
    box(3.35*s,.14,.48,1.12,.36,.51,cream)
    box(0,2.57*s+.14,1.16,.39,.36,.51,cream)
    for a in (-1,1):
        for x,z,w,d in [(4.12*s,.23+1.41*a,.48,1.42),(2.64*a,.2+2.68*s,1.82,.52)]:
            box(x,z,w,d,.06,.41,"515b69")
            box(x,z,w-.05,d-.05,.41,.52,"9babb7")
for k in range(28):
    a=rng.random()*tau
    r=rng.uniform(.28,.92)
    box(cos(a)*r*3,.14+sin(a)*r*2.52,rng.uniform(.06,.27),.03,.437,.437,"89d2ee")
fixture(0,.22,8.85,5.97)
flush("Courtyard • stone benches and pool")
jet(0,0,.4)
flush("Fountain crown")
def plant(x,z,k):
    oval(x,z,.53,.53,.07,.09,"7a7f80",10)
    oval(x,z,.38,.38,.09,.45,"be6c48" if k%2 else "8792d9",9)
    oval(x,z,.44,.44,.43,.53,"713f3c",10)
    box(x,z,.095,.095,.5,1.03,"4d582f")
    for i in range(7):
        a=i*tau/7
        u,v=.41*cos(a),.41*sin(a)
        h=.82+.27*(i%3)
        c=["265239","387045","549443","618d33","36734a"][i%5]
        tip=(x+u,z+v,h-.18)
        left=(x+u*.49+v*.38,z+v*.49-u*.38,h+.04)
        right=(x+u*.49-v*.38,z+v*.49+u*.38,h+.04)
        face([(x,z,h),left,tip],c)
        face([(x,z,h),tip,right],shade(c,.78))
    if k%3==0:
        for a,b in [(.14,.1),(-.09,-.11),(-.12,.13)]:
            box(x+a,z+b,.14,.14,1.02,1.16,"de6788")
            box(x+a,z+b,.07,.07,1.16,1.19,"ffe595")

for s in (-1,1):
    for i in range(3):
        x,z=s*(2.29+.84*i),-3.68
        plant(x,z,i)
        fixture(x,z,.6,.54)
flush("Potted plants by rear wall")
group("06   Garden walks")
def railing(x,z,dx,dz,n):
    for i in range(n+1):
        a,b=x+i*dx,z+i*dz
        box(a,b,.12,.12,.08,.86,"4b3030")
        box(a,b,.148,.148,.83,.96,"daa851")
        if i==n:
            break
        for j in range(4):
            h=.66+.05*(j-1.5)**2
            box(a+dx*(j+.5)/4,b+dz*(j+.5)/4,abs(dx)/4+.044,abs(dz)/4+.044,h,h+.09,"6c232a")
for x,start in [(-17.6,22.5),(-6.16,26.88),(6.16,26.88),(17.6,22.5)]:
    end=34.2
    d=end-start
    tiles(x,(start+end)/2,2.98,d)
    jet(x,start+1.45)
    railing(x-1.37,start+.09,2.74/3,0,3)
    for s in (-1,1):
        railing(x+s*1.37,start+.09,0,(d-.18)/round(d),round(d))
    for j in range(6 if d>8 else 4):
        plant(x+(-1)**j*.44,start+3.23+j*(d-3.8)/(5 if d>8 else 3),j)
    fixture(x,(start+end)/2,3,d)
    flush("Garden walk with fountain and brass posts",x,start)
path = root/"src/room-map.json"
path.write_text(json.dumps(dict(bounds=bounds,obstacles=obstacles,zones=zones),indent=2)+"\n")

# Geometry is complete before creating cameras, so the export has no scene rigs.
target = root/"public/models/classroom.glb"
bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',
                          export_normals=False,export_texcoords=False,export_materials='NONE',
                          export_vertex_color='ACTIVE',export_all_vertex_colors=True,
                          export_active_vertex_color_when_no_material=True,export_animations=False)
group("07   Reference cameras")
def camera(title, focus, offset, frame):
    data=bpy.data.cameras.new(title)
    data.type='ORTHO'
    data.ortho_scale=frame
    obj=bpy.data.objects.new(title,data)
    collection.objects.link(obj)
    obj.location = Vector(focus)+Vector(offset)
    obj.rotation_euler = (-Vector(offset)).to_track_quat('-Z','Y').to_euler()
    return obj

plan = camera("Plan • full room",(0,-15,0),(0,-.1,80),69)
aisle = camera("Study hall • 05m47s",(-2,-10,0),(0,-18,67),41.5)
detail = camera("Courtyard • three quarter",(-3,-8,0),(19,-33,36),35)
wide = camera("Dollhouse",(0,-15,0),(24,-62,62),80)
scene.camera=aisle
scene.render.engine='CYCLES'
scene.cycles.samples=4
scene.cycles.use_denoising=False
scene.cycles.max_bounces=1
scene.render.film_transparent=True
scene.render.image_settings.color_depth="8"
scene.view_settings.view_transform="Standard"
scene.render.image_settings.file_format='WEBP'
scene.render.image_settings.quality=96
scene.render.image_settings.color_mode='RGBA'
scene.render.resolution_percentage=100
scene.render.resolution_x=1656
scene.render.resolution_y=1028
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.shading.color_type='VERTEX'
        area.spaces.active.shading.light='FLAT'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'models/StudyHall.blend'),compress=True)
for cam,w,h,filename in [(plan,2070,1215,'public/images/room.webp'),
                         (detail,900,620,'public/images/courtyard.webp'),
                         (wide,1900,1170,'docs/dollhouse.webp'),
                         (wide,760,468,'public/images/hall.webp'),
                         (aisle,1656,1028,'docs/aisle.webp')]:
    scene.camera=cam
    scene.render.resolution_x=w
    scene.render.resolution_y=h
    scene.render.filepath=str(root/filename)
    bpy.ops.render.render(write_still=True)
