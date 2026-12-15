import {
  BoxGeometry, CircleGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial,
  OrthographicCamera, RingGeometry, Scene, Vector3, WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { canStand, route, start, zoneAt, zones, type Position } from './roomWalk'

export type View = { angled:boolean, overview:boolean, zoom:number }
export const defaultView:View = { angled:false, overview:false, zoom:1 }
export type Controls = { setView:(view:View)=>void, reset:(point?:Position)=>void, dispose:()=>void }

function student() {
  const body = new Group()
  const cube = new BoxGeometry()
  const colors = new Map<number,MeshBasicMaterial>()
  const hair = 0x242335, skin = 0xaf6440, shirt = 0x357aba, navy = 0x283557
  function block(group:Group, color:number, x:number, y:number, z:number, w:number, h:number, d:number) {
    if (!colors.has(color)) colors.set(color,new MeshBasicMaterial({color}))
    const mesh = new Mesh(cube,colors.get(color))
    mesh.position.set(x,y,z)
    mesh.scale.set(w,h,d)
    group.add(mesh)
  }
  block(body,navy,0,.41,0,.38,.36,.21)
  block(body,shirt,0,.48,.04,.41,.27,.19)
  block(body,0x83d1ff,0,.48,.15,.055,.18,.02)
  block(body,hair,0,.86,0,.55,.50,.37)
  block(body,skin,0,.75,.1,.48,.35,.26)
  block(body,0x783c31,0,.61,.23,.3,.07,.02)
  block(body,hair,0,.96,.18,.49,.17,.16)
  block(body,0x42394d,0,1.1,0,.45,.08,.3)
  const legs:Group[] = [], arms:Group[] = []
  for (const side of [-1,1]) {
    block(body,hair,side*.12,.77,.24,.065,.09,.03)
    block(body,skin,side*.26,.72,0,.08,.12,.15)
    const leg = new Group(), arm = new Group()
    leg.position.set(side*.107,.3,0)
    arm.position.set(side*.24,.52,0)
    block(leg,navy,0,-.12,0,.16,.26,.17)
    block(leg,hair,0,-.25,.04,.18,.1,.24)
    block(arm,shirt,0,-.04,0,.12,.2,.17)
    block(arm,skin,0,-.2,0,.12,.14,.16)
    body.add(leg,arm)
    legs.push(leg)
    arms.push(arm)
  }
  const shadow = new Mesh(new CircleGeometry(.4,16),new MeshBasicMaterial({color:0x331d24,transparent:true,opacity:.25}))
  shadow.rotation.x = -Math.PI/2
  shadow.scale.y = .67
  shadow.position.y = .08
  const avatar = new Group()
  avatar.add(shadow,body)
  body.position.y = .11
  return {
    avatar,
    pose:(pitch:number, phase:number, facing:number)=>{
      body.rotation.set(-pitch*.94,facing,0)
      legs.forEach((leg,i)=>{
        const swing = Math.sin(phase)*(i?1:-1)
        leg.rotation.x = swing*.8
        arms[i].rotation.x = -swing*.7
        arms[i].rotation.z = (i?1:-1)*(.16+.16*Math.abs(swing))
      })
    },
  }
}

function disposeMeshes(root:Group|Scene) {
  root.traverse(node=>{
    if (!(node instanceof Mesh)) return
    node.geometry.dispose()
    for (const material of [node.material].flat()) material.dispose()
  })
}

type Stage = {
  canvas:HTMLCanvasElement, tag:HTMLElement, highlight:HTMLElement,
  loaded:()=>void, failed:()=>void, enter:(zone:number)=>void, interact:()=>void,
}

export function mountRoom({canvas,tag,highlight,loaded,failed,enter,interact}:Stage):Controls {
  const context = canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'low-power'})
  if (!context) throw new Error('WebGL 2 unavailable')
  const renderer = new WebGLRenderer({canvas,context})
  renderer.setClearColor(0x111329)
  const scene = new Scene()
  const camera = new OrthographicCamera(-1,1,1,-1,.1,190)
  const {avatar,pose} = student()
  const marker = new Mesh(new RingGeometry(.19,.29,24),new MeshBasicMaterial({color:0xffffff}))
  marker.rotation.x = -Math.PI/2
  marker.visible = false
  scene.add(avatar,marker)
  const abort = new AbortController()
  const options = {signal:abort.signal}
  let ready = false
  let view = defaultView
  let position = {...start}
  let zone = -1
  let path:Position[] = []
  let phase = 0, facing = 0
  let frame = 0, previous = 0
  const keys = new Set<string>()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const keyboard:Record<string,number[]> = {
    w:[0,-1], a:[-1,0], s:[0,1], d:[1,0],
    arrowup:[0,-1], arrowleft:[-1,0], arrowdown:[0,1], arrowright:[1,0],
  }
  function request() {
    if (!frame && ready && !document.hidden && !abort.signal.aborted) frame = requestAnimationFrame(draw)
  }
  function move(dt:number) {
    let dx=0, dz=0
    for (const key of keys) {
      dx += keyboard[key][0]
      dz += keyboard[key][1]
    }
    const next = path[0]
    if (next) {
      dx = next.x-position.x
      dz = next.z-position.z
    }
    const distance = Math.hypot(dx,dz)
    const step = Math.min(distance,dt*5.8)
    let walking = false
    if (step) {
      const x = position.x+dx*step/distance
      const z = position.z+dz*step/distance
      if (next || canStand(x,position.z)) position.x = x
      if (next || canStand(position.x,z)) position.z = z
      if (next && distance <= step) path.shift()
      walking = true
      if (dx) facing = Math.sign(dx)*.3
      else facing = 0
    }
    phase = walking && !reduced.matches ? phase+step*4 : 0
    marker.visible = path.length>0
    const now = zoneAt(position)
    if (now !== zone) { zone=now; enter(zone) }
  }
  function draw(time:number) {
    frame = 0
    if (document.hidden || !ready) return
    move(previous ? Math.min((time-previous)/1000,.045) : 1/60)
    const width = canvas.clientWidth, height = canvas.clientHeight
    if (!width || !height) return
    const aspect = width/height
    const pitch = (view.angled ? 47 : 75)*Math.PI/180
    const range = view.overview ? Math.max(43,70/aspect) : Math.min(26,42/aspect)/view.zoom
    const x = view.overview ? 0 : position.x
    const z = view.overview ? 15 : position.z
    camera.left = -range*aspect/2
    camera.right = -camera.left
    camera.top = range/2
    camera.bottom = -camera.top
    camera.position.set(x,90*Math.sin(pitch),z+90*Math.cos(pitch))
    camera.lookAt(x,0,z)
    camera.updateProjectionMatrix()
    avatar.position.set(position.x,0,position.z)
    pose(pitch,phase,facing)
    renderer.render(scene,camera)
    const project = (x:number,z:number,y=0)=>{
      const v = new Vector3(x,y,z).project(camera)
      return {x:(v.x+1)*width/2, y:(1-v.y)*height/2}
    }
    const foot = project(position.x,position.z)
    tag.style.left = foot.x+'px'
    tag.style.top = (foot.y-1.36*height/range)+'px'
    const area = zones[zone]
    highlight.hidden = !area || view.overview || /kiosk|guide/i.test(area.name)
    if (!highlight.hidden) {
      const center = project(area.x,area.z,.34)
      highlight.style.left = center.x+'px'
      highlight.style.top = center.y+'px'
      highlight.style.width = (area.width+.5)*height/range+'px'
      highlight.style.height = ((area.depth+.5)*Math.sin(pitch)+Math.cos(pitch))*height/range+'px'
    }
    previous = keys.size || path.length ? time : 0
    if (previous) request()
  }
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.75))
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false)
    request()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  function pause() {
    keys.clear()
    path = []
    previous = 0
    cancelAnimationFrame(frame)
    frame = 0
    request()
  }
  window.addEventListener('blur',pause,options)
  document.addEventListener('visibilitychange',pause,options)
  window.addEventListener('keydown',event=>{
    if (!ready || event.altKey || event.metaKey || event.ctrlKey ||
      (event.target instanceof Element && event.target.closest('dialog, input, textarea, select, [contenteditable]'))) return
    const key = event.key.toLowerCase()
    if (key==='x' && zone>=0 && !event.repeat) { interact(); return }
    if (!Object.hasOwn(keyboard,key)) return
    event.preventDefault()
    path = []
    keys.add(key)
    if (!event.repeat) move(1/60)
    request()
  },options)
  window.addEventListener('keyup',event=>{keys.delete(event.key.toLowerCase())},options)
  canvas.addEventListener('blur',()=>keys.clear(),options)
  canvas.addEventListener('click',event=>{
    if (!ready) return
    canvas.focus({preventScroll:true})
    keys.clear()
    const bounds = canvas.getBoundingClientRect()
    const p = new Vector3(2*(event.clientX-bounds.left)/bounds.width-1,1-2*(event.clientY-bounds.top)/bounds.height,0)
    p.unproject(camera)
    const direction = camera.getWorldDirection(new Vector3())
    p.addScaledVector(direction,-p.y/direction.y)
    path = route(position,p)
    const target = path.at(-1)
    if (target) marker.position.set(target.x,.1,target.z)
    request()
  },options)
  canvas.addEventListener('webglcontextlost',failed,options)

  async function load() {
    const response = await fetch('/models/classroom.glb',options)
    if (!response.ok) throw new Error('Room unavailable')
    const {scene:model} = await new GLTFLoader().parseAsync(await response.arrayBuffer(),'')
    if (abort.signal.aborted) return disposeMeshes(model)
    const material = new MeshBasicMaterial({vertexColors:true,side:DoubleSide})
    model.traverse(node=>{
      if (!(node instanceof Mesh)) return
      for (const original of [node.material].flat()) original.dispose()
      node.material = material
    })
    scene.add(model)
    ready = true
    request()
    loaded()
  }
  load().catch(()=>{ if (!abort.signal.aborted) failed() })

  return {
    setView(next) { view = next; request() },
    reset(point=start) { if (canStand(point.x,point.z)) position={...point}; facing=0; pause() },
    dispose() {
      abort.abort()
      observer.disconnect()
      cancelAnimationFrame(frame)
      disposeMeshes(scene)
      renderer.dispose()
    },
  }
}
