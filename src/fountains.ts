import {
  Color, DynamicDrawUsage, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, QuadraticBezierCurve3, Quaternion, RingGeometry, TubeGeometry,
  Vector3, type BufferGeometry,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const tau = Math.PI*2
const up = new Vector3(0,1,0)
const light = new Vector3(-.55,1,.45).normalize()
const blue = new Color(0x209fda), aqua = new Color(0x61efff), white = new Color(0xf5ffff)

// Match the hand-shaded classroom, including its unlit materials.
function shade(geometry:BufferGeometry,shadow:Color,highlight:Color) {
  const normal = geometry.getAttribute('normal')
  const direction = new Vector3(), color = new Color()
  const colors = new Float32BufferAttribute(new Float32Array(normal.count*3),3)
  for (let i=0;i<normal.count;i++) {
    const sun = direction.fromBufferAttribute(normal,i).dot(light)
    color.copy(shadow).lerp(highlight,Math.min(1,Math.max(0,sun+.18)))
    colors.setXYZ(i,color.r,color.g,color.b)
  }
  geometry.setAttribute('color',colors)
}

function fountain(x:number,z:number,main:boolean) {
  const start = new Vector3(x,main ? 1.83 : 1.43,z)
  const streams = main ? 8 : 4
  return Array.from({length:streams},(_,i)=>{
    const angle = tau*(i+.5)/streams
    const outer = Math.abs(Math.cos(angle))>.8
    const rise = main ? (outer ? 6.4 : 4.3) : 2.65
    const reach = outer ? 1 : .82
    const end = new Vector3(
      x+Math.cos(angle)*(main ? 2.38*reach : .44),
      main ? .43 : .38,
      z+Math.sin(angle)*(main ? 1.7*reach : .44),
    )
    const control = start.clone().lerp(end,.5)
    control.y += rise/2
    return {
      path:new QuadraticBezierCurve3(start,control,end),rise,
      phase:i*.37+Math.abs(x+z),flight:Math.sqrt(2*rise/9.81),
      count:main ? 10 : 7,radius:main ? .063 : .035,ripple:main ? .39 : .103,
    }
  })
}

// Taper the solid part of each jet after the crest. Drops continue along the same parabola.
function stream(path:QuadraticBezierCurve3,radius:number) {
  const split = .69
  const curve = new QuadraticBezierCurve3(path.v0,path.v0.clone().lerp(path.v1,split),path.getPoint(split))
  const tube = new TubeGeometry(curve,12,radius,6,false)
  const {position,normal,uv} = tube.attributes
  for (let i=0;i<position.count;i++) {
    const inset = radius*.55*uv.getX(i)**2
    position.setXYZ(i,position.getX(i)-inset*normal.getX(i),
      position.getY(i)-inset*normal.getY(i),position.getZ(i)-inset*normal.getZ(i))
  }
  return tube
}

export function createFountains() {
  const group = new Group()
  const jets = [
    ...fountain(0,0,true),
    ...fountain(-17.6,23.95,false), ...fountain(17.6,23.95,false),
    ...fountain(-6.16,28.33,false), ...fountain(6.16,28.33,false),
  ]
  const water = new MeshBasicMaterial({vertexColors:true})
  const tubes = jets.map(jet=>stream(jet.path,jet.radius))
  const streams = new Mesh(mergeGeometries(tubes),water)
  for (const tube of tubes) tube.dispose()
  shade(streams.geometry,blue,aqua)
  const glints = Array.from({length:24},(_,i)=>{
    const angle = i*2.4, radius = .34+.56*(i%7)/6
    return {x:3.15*radius*Math.cos(angle),z:.14+2.4*radius*Math.sin(angle),phase:i*1.39}
  })
  const bead = new IcosahedronGeometry()
  shade(bead,aqua,white)
  const drops = new InstancedMesh(bead,water,jets.reduce((n,jet)=>n+jet.count+3,glints.length))
  const rings = new InstancedMesh(new RingGeometry(.86,1,20).rotateX(-Math.PI/2),
    new MeshBasicMaterial({transparent:true,opacity:.77,depthWrite:false}),jets.length*2)
  drops.instanceMatrix.setUsage(DynamicDrawUsage)
  rings.instanceMatrix.setUsage(DynamicDrawUsage)
  group.add(streams,drops,rings)

  const matrix = new Matrix4(), rotation = new Quaternion(), point = new Vector3()
  const scale = new Vector3(), tangent = new Vector3(), color = new Color(), pool = new Color(0x66c1e8)
  function update(time:number) {
    let drop = 0, ring = 0
    for (const {path,rise,phase,radius,flight,count,ripple} of jets) {
      const start = path.v0, end = path.v2
      const beat = time*count/flight+phase
      for (let j=0;j<count;j++) {
        const t = ((beat+j)%count)/count
        path.getPoint(t,point)
        tangent.subVectors(end,start)
        tangent.y += rise*(1-2*t)
        const width = radius*(1+.23*Math.sin(phase+j*2.4))
        scale.set(width,width+.28*tangent.length()/count,width).multiplyScalar(Math.min(1,t*count*2))
        rotation.setFromUnitVectors(up,tangent.normalize())
        drops.setMatrixAt(drop++,matrix.compose(point,rotation,scale))
      }
      // Spray and expanding wave fronts follow the same impact clock as the falling beads.
      for (let j=0;j<3;j++) {
        const t = ((beat+j)%3)/3, angle = phase+j*tau/3
        const spread = t*ripple*.78, size = radius*(1-t*t)
        matrix.makeScale(size,size*1.4,size)
        matrix.setPosition(end.x+spread*Math.cos(angle),end.y+radius*13*t*(1-t),end.z+spread*Math.sin(angle))
        drops.setMatrixAt(drop++,matrix)
      }
      for (let j=0;j<2;j++) {
        const t = ((beat/3+j)%2)/2, size = ripple*(.12+.88*t)
        rings.setMatrixAt(ring,matrix.makeScale(size,1,size).setPosition(end.x,end.y+.016,end.z))
        rings.setColorAt(ring++,color.copy(white).lerp(pool,t*t))
      }
    }
    for (const {x,z,phase} of glints) {
      const wave = Math.sin(time*2.8+phase), shine = .5+.5*Math.cos(time*3.6+phase)
      matrix.makeScale(.17*shine,.014*shine,.034*shine)
      drops.setMatrixAt(drop++,matrix.setPosition(x+.09*wave,.45,z+.04*wave))
    }
    drops.instanceMatrix.needsUpdate = true
    rings.instanceMatrix.needsUpdate = true
    if (rings.instanceColor) rings.instanceColor.needsUpdate = true
  }
  update(0)
  return {
    group,update,
    dispose() {
      drops.dispose()
      rings.dispose()
      streams.geometry.dispose()
      bead.dispose()
      rings.geometry.dispose()
      water.dispose()
      rings.material.dispose()
    },
  }
}
