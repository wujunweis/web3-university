import {
  BoxGeometry, CanvasTexture, CylinderGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial,
  Object3D, OctahedronGeometry, PlaneGeometry, SRGBColorSpace,
} from 'three'

// Coordinates on the backboard, in pixels. The nozzle and the paint share the same path.
const paths = [
  [[112,48],[127,146],[174,71],[197,146],[244,48]],
  [[300,48],[373,48]],
  [[347,48],[326,126],[310,143],[282,148],[258,133],[255,118]],
  [[403,48],[418,146],[465,71],[488,146],[535,48]],
]
const strokes = paths.flatMap(line=>line.slice(1).map(([x,y],i)=>{
  const [a,b] = line[i]
  return {a,b,x,y,length:Math.hypot(x-a,y-b)}
}))
const total = strokes.reduce((sum,stroke)=>sum+stroke.length,0)
const paints = ['#50ffdc','#ffcb50','#ff88c2']

export function createArtWall() {
  const group = new Group()
  group.position.set(0,2.16,-4.53)
  group.rotation.x = -.54
  const board = document.createElement('canvas')
  board.width = 640
  board.height = 200
  const ctx = board.getContext('2d')!
  const texture = new CanvasTexture(board)
  texture.colorSpace = SRGBColorSpace
  texture.generateMipmaps = false
  const frame = new Mesh(new BoxGeometry(6.58,2.18,.14),new MeshBasicMaterial({color:0x395076}))
  const sign = new Mesh(new PlaneGeometry(6.4,2),new MeshBasicMaterial({map:texture}))
  sign.position.z = .075
  group.add(frame,sign)
  const can = new Group()
  function band(radius:number,height:number,y:number,color:number) {
    const part = new Mesh(new CylinderGeometry(radius,radius,height,14),new MeshBasicMaterial({color}))
    part.position.y = y
    can.add(part)
    return part
  }
  const paint = band(.115,.37,-.28,0x50ffdc).material.color
  band(.12,.04,-.48,0xe6f1ff)
  band(.12,.05,-.08,0xbaccf0)
  band(.117,.11,-.27,0x29214d)
  band(.119,.04,-.27,0xffffff)
  band(.052,.075,-.02,0x212745)
  can.rotation.set(-.33,0,.42)
  can.scale.setScalar(1.25)
  const mist = new InstancedMesh(new OctahedronGeometry(1),new MeshBasicMaterial({color:paint}),48)
  mist.frustumCulled = false
  group.add(can,mist)
  const dot = new Object3D()

  function draw(distance:number,color:string,width:number,offset=0) {
    ctx.beginPath()
    let x=0, y=0
    for (const s of strokes) {
      if (x!==s.a || y!==s.b) ctx.moveTo(s.a,s.b+offset)
      const ratio = Math.min(1,distance/s.length)
      x = s.a+(s.x-s.a)*ratio
      y = s.b+(s.y-s.b)*ratio
      ctx.lineTo(x,y+offset)
      distance -= s.length
      if (distance<=0) break
    }
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
    return {x,y}
  }

  let last = -1
  function update(time:number) {
    const tick = Math.floor(time*24)
    if (tick===last) return
    last = tick
    const cycle = Math.floor(time/9)
    const fraction = Math.min(1,(time%9)/7)
    const color = paints[(cycle+1)%paints.length]
    ctx.fillStyle = '#202453'
    ctx.fillRect(0,0,640,200)
    ctx.fillStyle = '#343567'
    for (let y=0;y<200;y+=25) for (let x=y%2?-36:0;x<640;x+=72) ctx.fillRect(x,y,70,23)
    ctx.lineCap = ctx.lineJoin = 'round'
    draw(total,'#111536',46,7)
    draw(total,'#ffffff',42)
    draw(total,'#352477',35)
    draw(total,paints[cycle%paints.length],24)
    const {x,y} = draw(fraction*total,color,24)
    // Paint flecks stay in place once the nozzle has passed.
    for (let i=0;i<strokes.length;i++) {
      const s = strokes[i]
      ctx.fillStyle = i<strokes.length*fraction ? color : paints[cycle%paints.length]
      for (let j=1;j<21;j++) {
        const r = 24+(j*137%26)
        ctx.fillRect(s.x+Math.cos(j*35+i)*r,s.y+Math.sin(j*35+i)*r,j%4+1,j%4+1)
      }
    }
    texture.needsUpdate = true
    can.visible = mist.visible = fraction<1
    if (!can.visible) return
    paint.set(color)
    mist.material.color.copy(paint)
    can.position.set((x-320)/100+.19,(100-y)/100-.04,.55)
    for (let i=0;i<mist.count;i++) {
      const u = (time*4+i*.618)%1, angle = i*2.4
      const radius = u*(.04+(i%9)*.024)
      dot.position.copy(can.position)
      dot.position.x += Math.cos(angle)*radius-.19*u
      dot.position.y += Math.sin(angle)*radius+.04*u
      dot.position.z -= u*.46
      dot.scale.setScalar(.024*(1-.55*u))
      dot.updateMatrix()
      mist.setMatrixAt(i,dot.matrix)
    }
    mist.instanceMatrix.needsUpdate = true
  }
  update(7)
  return {group,update}
}
