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
grain = random.Random(349)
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

def disc(x,z,d,h,c,n=16):
    oval(x,z,d,d,h,h,c,n)

def diamond(x,z,w,d,h,c):
    prism([(x,z-d/2),(x+w/2,z),(x,z+d/2),(x-w/2,z)],h,h,c)

def taper(x,z,w,d,top_w,top_d,lo,hi,c,n=12):
    # A ring of individually shaded facets, with an open bottom.
    def ring(a,b,h):
        return [(x+a*cos(tau*i/n)/2,z+b*sin(tau*i/n)/2,h) for i in range(n)]
    bottom,top=ring(w,d,lo),ring(top_w,top_d,hi)
    for i in range(n):
        a=tau*(i-.5)/n
        face([bottom[i-1],bottom[i],top[i],top[i-1]],shade(c,.8+.12*(cos(a)-sin(a))))
    face(top,c)

def lantern(x,z,h):
    box(x,z,.331,.331,h,h+.096,"344656",.049)
    box(x,z,.138,.138,h+.096,h+.725,"34485f")
    box(x,z,.212,.212,h+.628,h+.721,"c78351")
    box(x,z,.432,.432,h+.721,h+.792,"313d54",.073)
    box(x,z,.313,.313,h+.792,h+1.202,"fff4ab")
    for a in (-1,1):
        for b in (-1,1):
            box(x+a*.148,z+b*.148,.036,.036,h+.792,h+1.202,"40536a")
    box(x,z,.446,.446,h+1.202,h+1.277,"e6b85f",.05)
    taper(x,z,.59,.59,.143,.143,h+1.277,h+1.473,"406a77",8)
    box(x,z,.108,.108,h+1.471,h+1.582,"ffc979",.023)

def blossom(x,z,h,c,r):
    for i in range(5):
        a=i*tau/5
        u,v=r*cos(a),r*sin(a)
        face([(x,z,h),(x+u*.57+v*.4,z+v*.57-u*.4,h+.037),
              (x+u,z+v,h+.057),(x+u*.57-v*.4,z+v*.57+u*.4,h+.037)],c)
    disc(x,z,r*.76,h+.059,"ffe782",6)

def foliage(x,z,h,r,k):
    for i in range(11):
        a=i*tau/7+k
        length=r if i<7 else r*.67
        u,v=length*cos(a),length*sin(a)
        c=["2d8065","72ab51","50a36c","468544","86bd5e"][i%5]
        y=h+r*(.25+.09*(i%4))+(r*.48 if i>=7 else 0)
        tip=(x+u,z+v,y)
        mid=(x+u*.51,z+v*.51,y+r*.19)
        root=(x,z,h)
        left=(mid[0]+v*.31,mid[1]-u*.31,y-.042)
        right=(mid[0]-v*.31,mid[1]+u*.31,y-.042)
        face([root,left,mid],shade(c,.77))
        face([left,tip,mid],c)
        face([root,mid,right],shade(c,.64))
        face([mid,tip,right],shade(c,.84))
    if k%3!=1:
        bloom=["f27e85","f19d46","fff5c6"][k%3]
        blossom(x,z,h+r*1.04,bloom,r*.44)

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
        c=rng.choice(["ca905d","cf9562","c88b59","c98f5c","cb915e"])
        start=x
        while start<u:
            end=min(u,start+grain.uniform(2.8,6.8))
            if u-end<.5:
                end=u
            box((start+end)/2,zz,end-start-.023,step-.009,0,0,shade(c,grain.uniform(.974,1.026)))
            start=end
        for k in range(3):
            xx=rng.uniform(x+1,u-1)
            box(xx,zz,rng.uniform(.15,1.2),.014,.003,.003,shade(c,.965))
    flush("Maple boards %d"%(i+1))
for x,z,d in [(-28.2,6.6,10.4),(28.2,6.6,10.4),(-6.6,13.15,12.45),(6.6,13.15,12.45)]:
    for i in range(round(d/.2)):
        box(x,z-d/2+i*.2,7.9,.034,.005,.005,"bc8254")
for x in (-13.2,0,13.2):
    # Fine marquetry framing the walkable aisles.
    for side in (-1,1):
        for dx,w,c in [(1.6,.048,"a96741"),(1.69,.05,"e5af73")]:
            box(x+side*dx,13.25,w,13.72,.006,.006,c)
        for z in (6.39,13.25,20.11):
            diamond(x+side*1.65,z,.31,.44,.007,"935335")
            diamond(x+side*1.65,z,.15,.26,.008,"f4ce88")
    for z in (8.85,17.65):
        for i in range(4):
            a,b=x+(.42 if i%2==0 else -.42),z+(i-1.5)*.88
            for dz,w,c,h in ((.04,.16,"b9a9aa",.009),(0,.13,"d9ddf0",.013)):
                stroke(a,b+.38,a,b-.24,w*1.9,h,c)
                for s in (-1,1):
                    stroke(a+s*.31,b+.03+dz,a-s*.04,b-.34+dz,w*1.8,h,c)
# A brass compass and open book set into the maple between the arrows.
for j,(d,c) in enumerate([(3,"864f39"),(2.87,"f5c87b"),(2.74,"2b4153"),
                           (2.47,"d99858"),(2.39,"347579")]):
    disc(0,13.25,d,.009+j*.004,c,48)
for i in range(24):
    a=i*tau/24
    stroke(1.27*cos(a),13.25+1.27*sin(a),1.33*cos(a),13.25+1.33*sin(a),.048,.028,"ffe4a3")
for s in (-1,1):
    for t in (-1,1):
        diamond(.74*s,13.25+.7*t,.14,.22,.028,"ffd288")
    diamond(0,13.25+s*.8,.28,.52,.028,"f6b558")
    diamond(s*.97,13.25,.25,.17,.028,"f6b558")
    for j,(w,c) in enumerate([(.78,"223d52"),(.75,"e7ab54"),(.67,"fff4d0")]):
        h=.031+j*.004
        z=13.25-.062*j
        prism([(0,z-.16),(.31*s,z-.28),(s*w,z-.28),(s*w,z+.41),(.31*s,z+.41),(0,z+.53)],h,h,c)
    for t in range(3):
        z=13.09+t*.14
        stroke(s*.11,z+.08,s*.52,z,.046,.044,"bb7e4a")
box(0,13.31,.04,.7,.045,.045,"b46f40")
for s in (-1,1):
    # Frame the two lounges with inlaid lines under the foot traffic.
    for a in (-1,1):
        x,z=25.5*s,19.64
        for offset,c in [(0,"a06040"),(.128,"eab679")]:
            box(x+a*(3.208+offset),z,.055,10.73,.008,.008,c)
            box(x,z+a*(5.35+offset),6.44,.055,.008,.008,c)
        for b in (-1,1):
            diamond(x+a*3.28,z+b*5.41,.61,.61,.011,"a56843")
            diamond(x+a*3.28,z+b*5.41,.39,.39,.013,"f4cd83")
            diamond(x+a*3.28,z+b*5.41,.24,.24,.016,"3f7875")
    for dx,dz in [(0,0),(0,.88),(.9,.88),(.9,1.76)]:
        x,z=s*(18.85+dx),2.7+dz
        stroke(x-.2*s,z-.2,x+.24*s,z+.24,.29,.01,cream)
        stroke(x-.3*s,z-.2,x+.16*s,z-.2,.19,.01,cream)
        stroke(x-.2*s,z-.26,x-.2*s,z+.19,.19,.01,cream)
flush("Inlaid route arrows and floor grain")

group("02   Perimeter and numbered exits")
def wall(x,z,w,d):
    box(x,z,w,d,-.56,1.03,"73bfd5")
    box(x,z,w+.019,d+.019,.1,.18,"478da9")
    box(x,z,w+.026,d+.026,.846,.93,"f9cf86")
    box(x,z,w+.03,d+.03,.94,1.06,"baccf0")
    box(x,z,w,d,1.05,1.11,"c4d6f8")
    if w>d:
        box(x,z,w-.33,.088,1.115,1.115,"8fa8c9")
    else:
        box(x,z,.088,d-.33,1.115,1.115,"8fa8c9")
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
    for z in (1.16,13.28,23.01,29.02):
        lantern(s*33,z,1.11)
    for z in (8.5,18.1,26.03):
        box(s*33,z,.69,3.59,1.11,1.36,"935d44",.086)
        box(s*33,z,.54,3.45,1.36,1.37,"4f3935")
        for i in range(5):
            foliage(s*33,z+(i-2)*.692,1.37,.431,i)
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
    for s in (-1,1):
        box(x+s*.778,z,.158,.936,1.17,1.197,"49868f")
        box(x+s*.778,z,.084,.623,1.197,1.21,"91f7de")
    box(x,z-1.059,1.91,.714,.016,.016,"995640",.12)
    box(x,z-1.059,1.81,.614,.021,.021,"e69d5a",.098)
    for dx in (-.48,0,.48):
        diamond(x+dx,z-1.054,.272,.32,.026,"ffe1a2")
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
    if width>1:
        # Seat piping, split cushion and a contrasting woven pillow.
        part(-depth*.4,width-.33,.032,.61,.62,shade(c,1.13))
        part(-.06,.019,.46,.611,.613,shade(c,.74))
        for side in (-1,1):
            a=x+side*sz*(width/2-.35)+sx*.02
            b=z+side*sx*(width/2-.35)+sz*.02
            tint=("32b4a3" if sz else "ef775a") if c==cream else "edaf4d"
            if side==1 and width<1.5:
                continue
            box(a,b,.38,.39,.61,.7,shade(tint,.79),.083)
            taper(a,b,.41,.41,.32,.32,.7,.83,tint,8)
            diamond(a,b,.21,.25,.838,"fff1c9")
            diamond(a,b,.1,.13,.843,shade(tint,.84))

def table(x,z,w,d):
    for a in (-1,1):
        for b in (-1,1):
            box(x+a*(w/2-.19),z+b*(d/2-.18),.14,.14,.02,.83,"542e25")
    box(x,z,w+.1,d+.1,.69,.86,ink,.04)
    box(x,z,w,d,.84,.94,"985f40")
    box(x,z,w-.11,d-.12,.94,.95,wood)
    for i in range(3):
        box(x,z+(i-1)*d/4,w-.12,.008,.955,.955,"7b4436")

def laptop(x,z,accent):
    # The tilted screen faces the south seats and stays readable from above.
    box(x+.05,z+.05,.91,.57,.962,.962,"5e372e",.06)
    box(x,z,.86,.52,.965,1.015,"535f76",.031)
    box(x,z,.84,.5,1.015,1.036,"cedcef",.03)
    box(x,z-.065,.72,.23,1.04,1.04,"2d354c")
    for j in range(3):
        for i in range(7):
            box(x+.096*(i-3),z-.065+(j-1)*.071,.073,.045,1.046,1.046,"7686a1")
    box(x,z+.13,.226,.119,1.044,1.044,"8d9eb2")
    box(x,z-.222,.84,.06,1.031,1.09,"394255")
    def panel(u,v,w,d,c,offset):
        face([(x+i,z-.22-j*.56+offset,1.057+j*.83+offset)
              for i,j in [(u,v),(u+w,v),(u+w,v+d),(u,v+d)]],c)
    panel(-.422,0,.844,.59,"21243a",0)
    panel(-.38,.05,.76,.49,"36446b",.005)
    panel(-.38,.44,.76,.1,accent,.009)
    panel(-.38,.05,.14,.39,"222e4b",.009)
    for i,(w,c) in enumerate([(.44,"ffd471"),(.24,"f6ede5"),(.34,accent),(.18,"ffd471")]):
        panel(-.19+.05*(i%2),.345-i*.08,w,.041,c,.012)

def books(x,z,c):
    box(x+.026,z+.03,.53,.65,.963,.963,"623629")
    for j,tint in enumerate([c,"f2ae45" if c!="d45c50" else "32ac9f"]):
        h=.965+j*.11
        a=x-j*.045
        box(a,z,.48,.62,h,h+.107,tint)
        box(a+.03,z,.425,.629,h+.018,h+.081,"f3d7a3")
        box(a-.19,z,.039,.62,h+.11,h+.11,shade(tint,.74))
    box(x-.062,z-.074,.241,.129,1.191,1.191,"fff3c7")
    box(x-.062,z-.074,.165,.029,1.195,1.195,"96534c")
    box(x+.054,z+.311,.055,.12,1.144,1.144,c)

def book(x,z,c):
    box(x,z,.77,.55,.963,.989,c,.033)
    for s in (-1,1):
        box(x+s*.176,z,.339,.49,.99,1.043,"fff3cf")
        for j,w in enumerate([.23,.239,.153,.224]):
            box(x+s*.175,z-.105+j*.077,w,.024,1.051,1.051,"7c727b")
    box(x,z,.027,.51,1.04,1.053,"e3b875")
    box(x+.045,z+.198,.048,.242,1.053,1.055,"e9664a")

def coffee(x,z,c):
    disc(x+.024,z+.02,.405,.966,"59332d",10)
    disc(x,z,.38,.974,"f9e6c6",12)
    box(x+.155,z,.105,.126,1.03,1.124,c,.03)
    taper(x,z,.18,.18,.258,.258,.979,1.192,c,10)
    disc(x,z,.24,1.196,"ffedce",10)
    disc(x,z,.19,1.202,"6e392d",10)
    oval(x-.028,z-.028,.08,.039,1.21,1.21,"e4ad6c",7)

def lamp(x,z):
    # Banker’s lamp with a brass stem, amber diffuser and jade glass shade.
    disc(x+.025,z+.02,.43,.969,"5b332f")
    taper(x,z,.37,.37,.29,.29,.972,1.032,"e6aa55",10)
    box(x,z,.066,.072,1.032,1.55,"d58738")
    for s in (-1,1):
        box(x+s*.27,z,.06,.064,1.445,1.57,"ffcb76")
    box(x,z,.59,.061,1.414,1.457,"c88748")
    box(x,z,.49,.291,1.463,1.527,"ffdf8d",.048)
    taper(x,z,.65,.391,.464,.147,1.527,1.683,"219b85",10)
    box(x,z-.038,.324,.037,1.686,1.686,"96f5c2")

def rug(x,z,w,d,c):
    for j,(trim,tint) in enumerate([(0,"a76443"),(.082,"fcd38d"),(.163,shade(c,.6)),(.33,c)]):
        h=.02+j*.005
        box(x,z,w-trim,d-trim,h,h,tint,.062)
    for side in (-1,1):
        for i in range(-6,7):
            box(x+i*(w-.38)/12,z+side*d/2,.107,.164,.024,.024,"f9d7a1" if i%2 else shade(c,.68))
        for i in range(-3,4):
            diamond(x+side*(w/2-.26),z+i*(d-.79)/6,.154,.243,.04,"ffd594")
        for t in (-1,1):
            a,b=x+side*(w/2-.57),z+t*(d/2-.56)
            diamond(a,b,.523,.524,.04,"f4af70")
            diamond(a,b,.33,.33,.044,"fff0c4")
            diamond(a,b,.2,.2,.047,shade(c,.78))

for s in (-1,1):
    x=s*17.6
    for z in (8.32,16.28):
        rug(x,z,3.98,3.56,"6279a7" if z<10 else "4a9081")
        box(x,z,3.34,2.92,.042,.042,"514254",.15)
        table(x,z,1.93,2.63)
        if z<10:
            laptop(x-.43*s,z+.67,"77d5ee")
            coffee(x+.49*s,z+.79,"f08260")
            book(x+.405*s,z-.14,"4075b5")
            books(x-.44*s,z-.61,"d45c50")
            lamp(x+.391*s,z-.896)
        else:
            laptop(x+.43*s,z-.449,"55d8aa")
            lamp(x-.456*s,z-.89)
            books(x+.36*s,z+.735,"32798e")
            book(x-.431*s,z+.334,"b35040")
            coffee(x-.536*s,z-.306,"f7c042")
            stroke(x-.658*s,z+.938,x-.182*s,z+.78,.069,.966,"ffb846")
        for a in (-1,1):
            for b in (-1,0,1):
                seat(x+a*1.33,z+b*.88,a,0,.56,.52,"d99460")
        fixture(x,z,3.15,2.87,"Seminar table",1.75)
        flush("Six seat seminar table",x,z)
    x,z=s*6.6,15.36
    rug(x,z,4.71,4.71,"af5059" if s<0 else "347f80")
    for i,(d,c) in enumerate([(3.75,"f4ab70"),(3.63,"fad18f"),(3.51,"704256" if s<0 else "31516d")]):
        disc(x,z,d,.048+.004*i,c,12)
    oval(x,z,2.54,2.21,.064,.064,"503341")
    oval(x,z,.53,.53,.07,.84,"5b3129")
    oval(x,z,2.69,2.28,.73,.87,ink,32)
    oval(x,z,2.61,2.2,.87,.93,"c78446",32)
    oval(x,z,2.53,2.12,.93,.95,wood,32)
    laptop(x-.421*s,z+.023,"58dbbc" if s<0 else "cd93fa")
    lamp(x+.5*s,z-.479)
    book(x+.52*s,z+.293,"47868f")
    coffee(x-.184*s,z+.643,"5b9fe1")
    stroke(x+.82*s,z+.555,x+.457*s,z+.651,.055,.965,"ffbd4f")
    for a in (-1,1):
        seat(x+a*.45*s,z+a*1.72,0,a,1.9,.77,cream)
        seat(x+a*1.72,z-a*.45*s,a,0,1.4,.74,cream)
    fixture(x,z,4.09,4.1,"Round table",1.6)
    flush("Round table • floral rug",x,z)

for x,z,c,count,w in [(-25.5,17.17,"5678e5",2,1.7),(-25.5,22,"279460",4,1.92),
                     (25.5,17.17,cream,2,1.7),(25.5,22,"5678e5",4,1.92),
                     (-11.88,23.34,"527dff",4,1.17),(11.88,23.34,"288956",4,1.17),(0,22.52,cream,2,1.7)]:
    depth=w if count==4 else .9
    oval(x,z,w*1.38+1.05,w*1.11+.82,.012,.012,"b07951")
    table(x,z,w,depth)
    for s in (-1,1):
        seat(x,z+s*((w if count==4 else .9)/2+.44),0,s,w,.76,c)
        if count==4:
            seat(x+s*(w/2+.44),z,s,0,w,.76,c)
    if w<1.5:
        book(x,z+.187,"57a5bb")
        coffee(x+.213,z-.31,"f08558")
        stroke(x-.415,z-.35,x-.1,z-.216,.058,.973,"ffc353")
    elif count==4:
        books(x-.486,z+.29,"376cae" if x<0 else "d45c50")
        lamp(x-.423,z-.525)
        laptop(x+.361,z+.261,"56ceef")
        coffee(x+.451,z-.591,"e77541")
    elif x==0:
        laptop(x-.25,z+.076,"63d6ec")
        coffee(x+.491,z+.084,"67b396")
    else:
        books(x+.471,z,"377586")
        book(x-.321,z,"ea7a3e")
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
        box(a,z+.72,.82,.04,.14,.22,edge)
        box(a,z+.72,.49,.04,.61,.71,"211f37")
        box(a,z+.72,.765,.054,.923,1.013,"755567")
        box(a,z-.05,.765,1.17,1.06,1.12,edge)
        box(a,z-.03,.628,1,1.12,1.14,screen)
        oval(a,z-.15,.43,.5,1.14,1.15,edge,12)
        box(a,z-.11,.09,.19,1.15,1.16,screen)
        box(a,z-.28,.09,.08,1.15,1.16,screen)
        box(a,z+.45,.73,.16,1.053,1.15,edge)
        box(a,z+.451,.37,.063,1.155,1.155,"4b435e")
        box(a,z+.61,.24,.05,1.07,1.07,screen)
        box(a,z+1.33,.81,.82,.009,.009,"cb8276" if violet else "b4a572",.108)
        diamond(a,z+1.33,.374,.374,.014,"f2bdb2" if violet else "f1ce8a")
        diamond(a,z+1.33,.2,.2,.018,"cb8276" if violet else "b4a572")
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

def arc(x,z,w,d,thickness,h,c,start,end,n):
    def edge(i,inset):
        a=start+(end-start)*i/n
        return (x+(w/2-inset)*cos(a),z+(d/2-inset)*sin(a),h)
    for i in range(n):
        face([edge(i,0),edge(i+1,0),edge(i+1,thickness),edge(i,thickness)],c)

def jet(x,z,base=0):
    # The browser adds the moving streams at base + 1.4.
    for w,top,lo,hi,c in [(1.53,1.53,.024,.141,"536986"),(1.35,1.52,.141,.276,"7499b2"),
                          (1.52,1.59,.276,.32,"fcc57b"),(1.59,1.56,.32,.367,"dcefff"),
                          (1.14,1.14,.367,.38,"50c6dd"),(.55,.267,.38,.633,"6b8da3"),
                          (.28,.433,.633,.745,"ffbf63"),(.419,.895,.745,.913,"8db1c7"),
                          (.895,.888,.913,.958,"eff7ff"),(.715,.715,.958,.98,"50c6df"),
                          (.269,.154,.98,1.211,"457293"),(.154,.348,1.211,1.28,"faa951"),
                          (.348,.278,1.28,1.352,"ffe295"),(.18,.16,1.352,1.4,"62919f")]:
        taper(x,z,w,w,top,top,base+lo,base+hi,c,16)
    disc(x,z,.123,base+1.405,"245879",10)
    for i in range(12):
        a=tau*i/12
        arc(x,z,1.485,1.485,.108,base+.373,"9db2ce" if i%2 else "56a7bc",a+.053,a+.47,2)
    for i in range(4):
        a=tau*i/4
        arc(x,z,1.03,1.03,.033,base+.387,"c0f5f7",a,a+1.02,4)

tiles(0,.22,10.03,7.47)
for w,d,h1,h2,c in [(7.53,5.94,.06,.18,"586879"),(7.32,5.76,.17,.36,"b6cae8"),
                     (7.27,5.72,.36,.39,"ffd17a"),(7.22,5.66,.39,.41,"d3e7fc"),
                     (6.61,5.06,.41,.416,"317bac"),(6.41,4.86,.416,.42,"369fc4"),
                     (6.17,4.62,.42,.425,"51c4df"),(5.81,4.26,.425,.43,"53bade")]:
    oval(0,.14,w,d,h1,h2,c,48)
for i in range(48):
    a=i*tau/48
    arc(0,.14,7.17,5.61,.227,.417,["b2cbdf","f2f9ff","b2cbdf","8db3cf"][i%4],a+.007,a+.124,1)
    if i%2:
        arc(0,.14,6.18,4.64,.036,.433,"8cecef",a,a+.106,2)
for i in range(8):
    a=i*tau/8
    arc(0,0,2.41,2.19,.048,.434,"79dbe6",a+.11,a+.61,5)
    arc(0,0,3.22,2.9,.028,.435,"a1ebf3",a,a+.33,4)
for s in (-1,1):
    for x,z,w,d in [(3.4*s,.14,.49,1.12),(0,2.6*s+.14,1.16,.448)]:
        box(x,z,w,d,.36,.51,"f3f6ff",.094)
        diamond(x,z,.396,.396,.515,"bd834d")
        diamond(x,z,.247,.247,.519,"4394aa")
    for a in (-1,1):
        for x,z,w,d in [(4.12*s,.23+1.41*a,.48,1.42),(2.64*a,.2+2.68*s,1.82,.52)]:
            box(x,z,w,d,.06,.41,"515b69")
            box(x,z,w-.05,d-.05,.41,.52,"81432c")
            for i in (-1,0,1):
                if w>d:
                    box(x,z+i*.149,w-.11,.13,.52,.582,cedar)
                else:
                    box(x+i*.132,z,.109,d-.11,.52,.582,cedar)
        lantern(4.08*s,.23+2.53*a,.07)
        x,z=2.197*s,.14+1.013*a
        for j,(dx,dz,d) in enumerate([(0,0,.53),(.24,-.25,.321),(-.3,.2,.338)]):
            b,t=x+dx*s,z+dz*a
            disc(b,t,d,.438+j*.005,["2e9a79","58be83","51af69"][j],10)
            stroke(b,t,b+.34*d*s,t+.29*d*a,.032,.451,"97d576")
        blossom(x,z,.458,"ff9baf" if s==a else "fff8ea",.201)
for k in range(28):
    a=rng.random()*tau
    r=rng.uniform(.28,.92)
    box(cos(a)*r*3,.14+sin(a)*r*2.52,rng.uniform(.06,.27),.036,.437,.437,"b0faff")
fixture(0,.22,8.85,5.97)
flush("Courtyard • stone benches and pool")
jet(0,0,.4)
flush("Fountain crown")
def plant(x,z,k):
    oval(x,z,.64,.64,.067,.089,"70757c",10)
    taper(x,z,.37,.37,.505,.505,.089,.517,"dc865d" if k%2 else "6a96c8",10)
    oval(x,z,.551,.551,.455,.556,"ffc682",10)
    disc(x,z,.487,.56,"553a3a",10)
    foliage(x,z,.56,.53 if k%2 else .452,k)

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
        lantern(x+s*1.005,start+.527,.077)
        # Narrow beds stay wholly within the non-walkable garden strip.
        a=x+s*1.064
        box(a,start+(d+2.327)/2,.464,d-2.705,.083,.298,"995639",.045)
        box(a,start+(d+2.327)/2,.397,d-2.768,.298,.307,"46573a")
        count=round((d-2.78)/.597)
        for j in range(count):
            foliage(a,start+2.93+j*(d-3.42)/(count-1),.307,.333,j+s)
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
