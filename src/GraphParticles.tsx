import { memo, useEffect, useRef } from 'react'
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Camera, Color, DynamicDrawUsage,
  Points, Scene, ShaderMaterial, Vector2, WebGLRenderer,
} from 'three'

interface ParticleView {
  width: number
  height: number
  points: Array<{ x:number, y:number, parent:number, color:string, highlight:boolean }>
  motion: boolean
  rotation: number
  tilt: number
}

const vertexShader = `
  uniform vec2 viewportSize;
  uniform float pixelRatio;
  attribute vec4 tint;
  varying vec4 light;
  varying float flare;
  void main() {
    vec2 clip = position.xy / viewportSize * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
    gl_PointSize = position.z * pixelRatio;
    flare = step(9.0, position.z);
    light = tint;
  }
`

const fragmentShader = `
  varying vec4 light;
  varying float flare;
  void main() {
    vec2 p = abs(gl_PointCoord * 2.0 - 1.0);
    float radius = dot(p, p);
    float glow = exp(-4.0 * radius);
    if (flare > 0.5) {
      if (radius >= 0.81) discard;
      float taper = clamp(1.0 - max(p.x, p.y), 0.0, 1.0);
      float ray = exp(-17.0 * min(p.x, p.y)) * pow(taper, 1.6);
      glow = (0.20 * glow + exp(-65.0 * radius) + ray) * (1.0 - smoothstep(0.36, 0.81, radius));
    }
    gl_FragColor = vec4(light.rgb, min(1.0, glow * light.a));
  }
`

// Stable seeds keep the same sky and dust pattern during searches and view changes.
function createField() {
  let seed = 8731
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const palette = ['#ececff','#a4bcff','#c4a8ff','#91ebff','#ffdda6'].map(hex=>new Color(hex).convertLinearToSRGB())
  const sky = Array.from({length:1600},(_,i)=>({
    x:random(), y:random(), depth:.12+.88*random()**2, phase:random()*Math.PI*2,
    color:palette[i%palette.length], flare:i%59===0,
  }))
  const halo = Array.from({length:105},(_,i)=>({
    angle:random()*Math.PI*2, radius:43+(random()-.5)*12,
    color:palette[i%4], size:i%42===0 ? 11 : 1.5+random()*2,
  }))
  const dust = Array.from({length:512},()=>({
    t:random(), spread:(random()-random())*11, size:1.6+random()*1.7,
  }))
  const geometry = new BufferGeometry()
  const positions = new BufferAttribute(new Float32Array(8192*3),3).setUsage(DynamicDrawUsage)
  const tints = new BufferAttribute(new Float32Array(8192*4),4).setUsage(DynamicDrawUsage)
  geometry.setAttribute('position',positions)
  geometry.setAttribute('tint',tints)
  let count = 0
  function add(x:number,y:number,size:number,color:Color,alpha:number) {
    positions.setXYZ(count,x,y,size)
    tints.setXYZW(count,color.r,color.g,color.b,alpha)
    count++
  }

  const color = new Color()
  function draw({width,height,points,rotation,tilt}:ParticleView,time:number) {
    count = 0
    const stars = Math.min(sky.length,Math.max(250,Math.round(width*height/565)))
    for (let i=0;i<stars;i++) {
      const star = sky[i], depth = star.depth
      const x = star.x + depth*(rotation*.13+time*.002)
      const y = star.y + depth*(tilt*.14+.009*Math.sin(time*.21+star.phase))
      const pulse = .75+.25*Math.sin(time*(.65+depth)+star.phase)
      const size = star.flare ? 16+14*depth : 1.65+1.8*depth
      add((x-Math.floor(x))*width,(y-Math.floor(y))*height,size,star.color,
        pulse*(star.flare ? .94 : .336+.66*depth))
    }
    const hub = points[0]
    if (hub) for (const spark of halo) {
      const angle = spark.angle+time*.19+rotation*.25
      const x = spark.radius*Math.cos(angle), y = spark.radius*.8*Math.sin(angle)
      add(hub.x+x*.94+y*.34,hub.y+y*.94-x*.34,spark.size,spark.color,.54+.32*Math.sin(4*angle+time))
    }

    // The quadratic control point is displaced .09 of the chord along its normal.
    const trail = 14, maxGrains = 42
    for (let i=1;i<points.length && count+trail+maxGrains<=positions.count;i++) {
      const point = points[i], start = points[point.parent]
      if (!start) continue
      const dx = point.x-start.x, dy = point.y-start.y
      const length = Math.hypot(dx,dy)
      if (length<12) continue
      color.set(point.color).convertLinearToSRGB()
      const intensity = point.highlight ? 1.45 : .84
      const onCurve = (t:number,spread:number,size:number,alpha:number)=>{
        const bend = .18*t*(1-t)+spread/length
        add(start.x+dx*t-dy*bend,start.y+dy*t+dx*bend,size,color,alpha*intensity)
      }
      const grains = Math.min(maxGrains,Math.round(length/4))
      for (let j=0;j<grains;j++) {
        const {t,spread,size} = dust[(i*43+j)%dust.length]
        onCurve(t,spread+Math.sin(time+t*46)*1.4,size,.36+.16*Math.sin(time*1.5+size*20))
      }
      const head = (time*.27+i*.618) % (point.highlight ? 1.12 : 2.4)
      const glint = point.highlight && length>75 ? 17 : 6
      for (let j=0;j<trail;j++) {
        const t = head-j*1.25/length
        if (t>0 && t<1) onCurve(t,0,j===0 ? glint : 4-j*.12,(1-j/trail)**2)
      }
    }
    geometry.setDrawRange(0,count)
    positions.addUpdateRange(0,count*3)
    tints.addUpdateRange(0,count*4)
    positions.needsUpdate = tints.needsUpdate = true
  }
  return {geometry,draw}
}

function mount(canvas:HTMLCanvasElement) {
  let renderer:WebGLRenderer
  try {
    const context = canvas.getContext('webgl2',{alpha:true,depth:false,powerPreference:'low-power'})
    if (!context) return
    renderer = new WebGLRenderer({canvas,context,alpha:true})
  } catch {
    // The SVG and HTML controls remain usable on devices without WebGL.
    return
  }
  const field = createField()
  const viewportSize = new Vector2()
  const pixelRatio = {value:1}
  const material = new ShaderMaterial({
    uniforms:{viewportSize:{value:viewportSize},pixelRatio},vertexShader,fragmentShader,
    blending:AdditiveBlending,transparent:true,depthWrite:false,depthTest:false,
  })
  const scene = new Scene(), camera = new Camera()
  const stars = new Points(field.geometry,material)
  stars.frustumCulled = false
  scene.add(stars)
  let view:ParticleView, frame = 0, last = 0, time = 0, visible = true, lost = false
  function request() {
    if (view && visible && !lost && !document.hidden && view.width>0 && view.height>0) {
      if (!frame) frame = requestAnimationFrame(draw)
    } else {
      cancelAnimationFrame(frame)
      frame = last = 0
    }
  }
  function draw(now:number) {
    frame = 0
    if (last && now-last<32) return request()
    const {width,height,motion} = view
    const ratio = Math.min(window.devicePixelRatio,1.75)
    if (width!==viewportSize.x || height!==viewportSize.y || ratio!==pixelRatio.value) {
      viewportSize.set(width,height)
      pixelRatio.value = ratio
      renderer.setDrawingBufferSize(width,height,ratio)
    }
    if (motion && last) time += Math.min(.1,(now-last)/1000)
    last = now
    field.draw(view,time)
    renderer.render(scene,camera)
    if (motion) request()
  }
  const observer = new IntersectionObserver(([entry])=>{ visible = entry.isIntersecting; request() })
  observer.observe(canvas)
  const events = new AbortController()
  const options = {signal:events.signal}
  document.addEventListener('visibilitychange',request,options)
  canvas.addEventListener('webglcontextlost',()=>{ lost = true; request() },options)
  canvas.addEventListener('webglcontextrestored',()=>{ lost = false; request() },options)
  return {
    update(next:ParticleView) {
      if (view?.motion!==next.motion) last = 0
      view = next
      request()
    },
    dispose() {
      events.abort()
      observer.disconnect()
      cancelAnimationFrame(frame)
      field.geometry.dispose()
      material.dispose()
      renderer.dispose()
    },
  }
}

export const GraphParticles = memo(function GraphParticles(view:ParticleView) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<ReturnType<typeof mount>>(undefined)
  useEffect(()=>{
    layer.current = mount(canvas.current!)
    return ()=>layer.current?.dispose()
  },[])
  useEffect(()=>layer.current?.update(view),[view])
  return <canvas ref={canvas} className="cg-particles" aria-hidden="true"/>
})
