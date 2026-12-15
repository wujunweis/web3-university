import {
  BoxGeometry, CircleGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, SkinnedMesh,
  OrthographicCamera, RingGeometry, Scene, Vector3, WebGLRenderer,
} from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { createArtWall } from './artWall'
import { createFountains } from './fountains'
import { character } from './roomCast'
import { canStand, route, start, zoneAt, zones, type Position } from './roomWalk'

export type View = { angled:boolean, overview:boolean, zoom:number }
export const defaultView:View = { angled:false, overview:false, zoom:1 }
export type Controls = { setView:(view:View)=>void, setMotion:(enabled:boolean)=>void, reset:(point?:Position,artWall?:boolean)=>void, dispose:()=>void }

function fallbackStudent() {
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
    if (node instanceof InstancedMesh) node.dispose()
    if (node instanceof SkinnedMesh) node.skeleton.dispose()
    for (const material of [node.material].flat()) {
      material.map?.image?.close?.()
      material.map?.dispose()
      material.dispose()
    }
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
  const art = createArtWall()
  const fountains = createFountains()
  const sun = new DirectionalLight(0xfff2cc,1.85)
  sun.position.set(-6,10,5)
  scene.add(art.group,fountains.group,sun,new HemisphereLight(0xfffaff,0xf8cbac,1.95))
  let player:ReturnType<typeof character> | undefined
  let fallback:ReturnType<typeof fallbackStudent> | undefined
  const guides:ReturnType<typeof character>[] = []
  const marker = new Mesh(new RingGeometry(.19,.29,24),new MeshBasicMaterial({color:0xffffff}))
  marker.rotation.x = -Math.PI/2
  marker.visible = false
  scene.add(marker)
  const abort = new AbortController()
  const options = {signal:abort.signal}
  let ready = false
  let view = defaultView
  let position = {...start}
  let zone = -1
  let path:Position[] = []
  let phase = 0, facing = 0, elapsed = 0, idleTimer = 0
  let artView = false
  let frame = 0, previous = 0
  const keys = new Set<string>()
  let motion = !matchMedia('(prefers-reduced-motion: reduce)').matches
  const keyboard:Record<string,number[]> = {
    w:[0,-1], a:[-1,0], s:[0,1], d:[1,0],
    arrowup:[0,-1], arrowleft:[-1,0], arrowdown:[0,1], arrowright:[1,0],
  }
  function request() {
    clearTimeout(idleTimer)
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
      const startX=position.x, startZ=position.z
      if (next || canStand(x,position.z)) position.x = x
      if (next || canStand(position.x,z)) position.z = z
      if (next && distance <= step) path.shift()
      walking = position.x!==startX || position.z!==startZ
      if (walking) {
        artView = false
        facing = Math.atan2(position.x-startX,position.z-startZ)
      }
    }
    phase = walking && motion ? phase+step*4 : 0
    marker.visible = path.length>0
    const now = zoneAt(position)
    if (now !== zone) { zone=now; enter(zone) }
    return walking
  }
  function draw(time:number) {
    frame = 0
    if (document.hidden || !ready) return
    const dt = previous ? Math.min((time-previous)/1000,.1) : 1/60
    const walking = move(Math.min(dt,.045))
    const width = canvas.clientWidth, height = canvas.clientHeight
    if (!width || !height) return
    const aspect = width/height
    const pitch = (view.angled ? 38 : 55)*Math.PI/180
    const range = view.overview ? Math.max(43,70/aspect) :
      (artView ? Math.max(23,16/aspect) : Math.min(26,42/aspect))/view.zoom
    const x = view.overview ? 0 : position.x
    const z = view.overview ? 15 : artView ? -.7 : position.z-(view.angled ? 0 : 2.4/view.zoom)
    camera.left = -range*aspect/2
    camera.right = -camera.left
    camera.top = range/2
    camera.bottom = -camera.top
    camera.position.set(x,90*Math.sin(pitch),z+90*Math.cos(pitch))
    camera.lookAt(x,0,z)
    camera.updateProjectionMatrix()
    if (player) {
      player.root.position.set(position.x,0,position.z)
      player.move(dt,walking,facing,motion)
    }
    if (fallback) {
      fallback.avatar.position.set(position.x,0,position.z)
      fallback.pose(pitch,phase,Math.sin(facing)*.3)
    }
    if (motion) {
      elapsed += dt
      fountains.update(elapsed)
      if (z+3 < range/Math.sin(pitch)/2) art.update(elapsed)
      for (const guide of guides) {
        const p = guide.root.position
        guide.greet(dt,Math.hypot(p.x-position.x,p.z-position.z)<3)
      }
    }
    renderer.render(scene,camera)
    const project = (x:number,z:number,y=0)=>{
      const v = new Vector3(x,y,z).project(camera)
      return {x:(v.x+1)*width/2, y:(1-v.y)*height/2}
    }
    const head = project(position.x,position.z,player ? 1.84 : 1.35)
    tag.style.left = head.x+'px'
    tag.style.top = (head.y-.32*height/range)+'px'
    const area = zones[zone]
    highlight.hidden = !area || view.overview || /kiosk|guide/i.test(area.name)
    if (!highlight.hidden) {
      const center = project(area.x,area.z,.34)
      highlight.style.left = center.x+'px'
      highlight.style.top = center.y+'px'
      highlight.style.width = (area.width+.5)*height/range+'px'
      highlight.style.height = ((area.depth+.5)*Math.sin(pitch)+Math.cos(pitch))*height/range+'px'
    }
    const active = keys.size || path.length
    previous = active || motion ? time : 0
    if (active) request()
    else if (motion) idleTimer = window.setTimeout(request,32)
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

  async function modelFile(name:string) {
    const response = await fetch('/models/'+name+'.glb',options)
    if (!response.ok) throw new Error('Model unavailable')
    return new GLTFLoader().parseAsync(await response.arrayBuffer(),'')
  }
  function vertexColors(group:Group,lit=false) {
    const material = lit ? new MeshLambertMaterial({vertexColors:true,side:DoubleSide}) :
      new MeshBasicMaterial({vertexColors:true,side:DoubleSide})
    group.traverse(node=>{
      if (!(node instanceof Mesh)) return
      for (const original of [node.material].flat()) original.dispose()
      node.material = material
    })
  }
  // The hall alone unlocks navigation. Props and rigs may arrive in any order.
  async function attach(name:string,add:(model:GLTF)=>void) {
    const model = await modelFile(name).catch(()=>undefined)
    if (!model) {
      if (name==='classroom' && !abort.signal.aborted) failed()
      return
    }
    if (abort.signal.aborted) return disposeMeshes(model.scene)
    try {
      add(model)
      request()
    } catch {
      disposeMeshes(model.scene)
      if (name==='classroom') failed()
    }
  }
  void attach('classroom',hall=>{
    vertexColors(hall.scene)
    scene.add(hall.scene)
    if (!player) {
      fallback = fallbackStudent()
      scene.add(fallback.avatar)
    }
    ready = true
    loaded()
  })
  void attach('library',shelf=>{
    vertexColors(shelf.scene,true)
    for (const side of [-1,1]) {
      const rack = shelf.scene.clone()
      rack.scale.setScalar(2.85)
      rack.position.set(side*9.1,1.11,-4.01)
      scene.add(rack)
    }
  })
  void attach('character-male-a',student=>{
    player = character(student,1.85)
    scene.add(player.root)
    if (fallback) {
      scene.remove(fallback.avatar)
      disposeMeshes(fallback.avatar)
      fallback = undefined
    }
  })
  for (const [name,side] of [['character-female-b',-1],['character-male-c',1]] as const) {
    void attach(name,model=>{
      const guide = character(model,1.68)
      guide.root.position.set(side*5.2,0,9.18)
      guide.root.rotation.y = -side*.68
      guides.push(guide)
      scene.add(guide.root)
    })
  }

  return {
    setView(next) { view = next; request() },
    setMotion(enabled) { motion = enabled; previous = 0; request() },
    reset(point=start,wall=false) {
      if (canStand(point.x,point.z)) position={...point}
      artView = wall
      facing = 0
      pause()
    },
    dispose() {
      abort.abort()
      observer.disconnect()
      cancelAnimationFrame(frame)
      clearTimeout(idleTimer)
      scene.remove(fountains.group)
      fountains.dispose()
      player?.dispose()
      for (const guide of guides) guide.dispose()
      disposeMeshes(scene)
      renderer.dispose()
    },
  }
}
