import {
  AnimationMixer, Box3, CircleGeometry, Group, LoopOnce, Mesh, MeshBasicMaterial,
  type AnimationAction,
} from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'

export function character(model:GLTF, height:number) {
  const root = new Group()
  const body = model.scene
  const mixer = new AnimationMixer(body)
  const action = (name:string)=>mixer.clipAction(model.animations.find(clip=>clip.name===name)!)
  const idle = action('idle'), walk = action('sprint'), nod = action('emote-yes')
  nod.setLoop(LoopOnce,1)
  let current = idle.play()
  mixer.update(0)
  const bounds = new Box3().setFromObject(body,true)
  const scale = height/(bounds.max.y-bounds.min.y)
  body.scale.multiplyScalar(scale)
  body.position.y = .07-bounds.min.y*scale
  const shadow = new Mesh(new CircleGeometry(height*.34,24),new MeshBasicMaterial({color:0x351f30,transparent:true,opacity:.24,depthWrite:false}))
  shadow.rotation.x = -Math.PI/2
  shadow.scale.y = .62
  shadow.position.y = .075
  root.add(shadow,body)
  function play(next:AnimationAction) {
    if (current===next) return
    current.fadeOut(.13)
    next.reset().fadeIn(.13).play()
    current = next
  }
  let nearby = false
  return {
    root,
    move(dt:number,walking:boolean,yaw:number,motion:boolean) {
      if (!motion) {
        body.rotation.y = yaw
        return
      }
      play(walking ? walk : idle)
      const turn = yaw-body.rotation.y
      body.rotation.y += Math.atan2(Math.sin(turn),Math.cos(turn)) * (1-Math.exp(-dt*20))
      mixer.update(dt)
    },
    greet(dt:number,near:boolean) {
      if (near && !nearby) play(nod)
      else if (!current.isRunning()) play(idle)
      nearby = near
      mixer.update(dt)
    },
    dispose() {
      mixer.stopAllAction()
      mixer.uncacheRoot(body)
    },
  }
}
