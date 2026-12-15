import { useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Minus, Plus, RotateCcw, Search } from 'lucide-react'
import { Euler, PerspectiveCamera, Vector3 } from 'three'
import type { Course } from './api'
import { tuition } from './Catalog'
import './course-graph.css'

interface Node {
  id: string
  title: string
  parent: number
  point: Vector3
  course?: Course
  lesson?: number
}

const colors = ['#bbabff', '#fce888', '#a8dcff']
const initialView = { yaw: 0, pitch: 0, zoom: 1 }
const circle = Math.PI * 2
const polar = (r:number, angle:number, z:number) => new Vector3(Math.cos(angle)*r, Math.sin(angle)*r, z)

// Each course gets an angular sector. Its lessons fan out along the outer ring.
function layout(courses: Course[]) {
  const nodes: Node[] = [{ id:'root', title:'WJW', parent:-1, point:new Vector3() }]
  const groups = new Map<string, Course[]>()
  for (const course of courses) {
    if (!groups.has(course.category)) groups.set(course.category, [])
    groups.get(course.category)!.push(course)
  }
  let offset = 0
  for (const [title, group] of groups) {
    const step = circle / courses.length
    const angle = Math.PI/2 - (offset + group.length/2) * step + Math.PI/3
    const parent = nodes.length
    nodes.push({ id:title, title, parent:0, point:polar(1.13, angle, -.28) })
    group.forEach((course,i)=>{
      const a = angle - (i - (group.length-1)/2)*step
      const index = nodes.length
      const depth = Math.sin((offset+i)*2.3)*.75
      nodes.push({ id:String(course.id), title:course.title, parent, point:polar(2.19, a, depth), course })
      course.lessons.forEach((lesson,j)=>{
        const arc = (j - (course.lessons.length-1)/2) * Math.min(.25, step*.8/course.lessons.length)
        nodes.push({ id:course.id+'-'+j, title:lesson.title, parent:index,
          point:polar(3.06, a+arc, depth/2+Math.sin(2*j)*.55), course, lesson:j })
      })
    })
    offset += group.length
  }
  return nodes
}

// Project into a square. DOM labels and SVG lines stay crisp without a WebGL context.
function project(nodes:Node[], selected:number, view:typeof initialView) {
  const camera = new PerspectiveCamera(40, 1, .1, 30)
  camera.position.z = 10
  camera.zoom = view.zoom
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  const spin = new Euler(view.pitch, view.yaw, 0)
  const focus = nodes[selected].point.clone().applyEuler(spin).multiplyScalar(1 - 1/view.zoom)
  return nodes.map(({point})=>{
    const pos = point.clone().applyEuler(spin).sub(focus)
    const scale = 10 / (10-pos.z)
    pos.project(camera)
    return { x:(1+pos.x)*50, y:(1-pos.y)*50, scale }
  })
}

export default function CourseGraph({ courses, open }:{courses:Course[], open:(id:number)=>void}) {
  const [text, search] = useState('')
  const [filter, setFilter] = useState('')
  const [selection, select] = useState('')
  const [view, setView] = useState(initialView)
  const drag = useRef<{x:number,y:number,yaw:number,pitch:number}|undefined>(undefined)
  const groups = [...new Set(courses.map(c=>c.category))]
  const filtered = useMemo(()=>courses.filter(c=>(!filter || filter===c.category) &&
    [c.title,c.instructor,c.id,c.category,...c.lessons.map(l=>l.title)].join(' ').toLowerCase()
      .includes(text.trim().toLowerCase())),[courses,filter,text])
  const nodes = useMemo(()=>layout(filtered),[filtered])
  const selected = Math.max(0,nodes.findIndex(n=>n.id===(selection || String(filtered[0]?.id))))
  const active = nodes[selected]
  const course = active.course ?? filtered[0]
  const points = project(nodes,selected,view)
  function reset() {
    select('')
    setView(initialView)
  }
  function choose(name:string) {
    setFilter(name)
    reset()
  }
  function zoom(step:number) {
    setView(v=>({...v,zoom:Math.max(1,Math.min(2.5,v.zoom+step))}))
  }
  return <section className="course-graph" aria-label="Course graph">
    <div className="cg-filter">
      <button aria-pressed={!filter} onClick={()=>choose('')}>All · {courses.length}</button>
      {groups.map((name,i)=><button key={name} aria-pressed={filter===name}
        onClick={()=>choose(name===filter?'':name)}>
        <i style={{background:colors[i%colors.length]}}/>{name} · {courses.filter(c=>c.category===name).length}
      </button>)}
    </div>
    <div className="cg-search">
      <h1>Course graph</h1>
      <label><Search/><input type="search" aria-label="Search courses and lessons" placeholder="Search graph"
        value={text} onChange={e=>{search(e.target.value);reset()}}/></label>
      <div className="cg-tools">
        <button onClick={()=>zoom(-.25)} disabled={view.zoom===1} aria-label="Zoom out"><Minus/></button>
        <span>{view.zoom*100}%</span>
        <button onClick={()=>zoom(.25)} disabled={view.zoom===2.5} aria-label="Zoom in"><Plus/></button>
        <button onClick={reset}><RotateCcw/>Reset view</button>
      </div>
      <p>Drag or use arrow keys to rotate. Select a point to explore a course.</p>
    </div>
    {course ? <>
      <div className="cg-orbit" tabIndex={0} role="group" aria-label="Rotate graph with arrow keys"
        onPointerDown={e=>{
          if ((e.target as HTMLElement).closest('button') || e.button!==0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = {x:e.clientX, y:e.clientY, yaw:view.yaw, pitch:view.pitch}
        }}
        onPointerMove={e=>{
          const start = drag.current
          if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return
          setView({...view, yaw:start.yaw+(e.clientX-start.x)*.009, pitch:start.pitch+(e.clientY-start.y)*.009})
        }}
        onLostPointerCapture={()=>{drag.current = undefined}}
        onKeyDown={e=>{
          const k = e.key
          if (!k.startsWith('Arrow')) return
          e.preventDefault()
          setView({...view, yaw:view.yaw+(k==='ArrowLeft'?-.18:k==='ArrowRight'? .18:0),
            pitch:view.pitch+(k==='ArrowUp'?-.18:k==='ArrowDown'? .18:0)})
        }}>
        <svg aria-hidden="true" viewBox="0 0 100 100">{nodes.map((n,i)=>n.parent>=0 &&
          <line key={n.id} x1={points[i].x} y1={points[i].y} x2={points[n.parent].x} y2={points[n.parent].y}
            stroke={n.course===course?'#8bfaffbb':'#c5cfe04d'}/>)}</svg>
        {nodes.map((n,i)=>{
          const {x,y,scale} = points[i]
          const name = n.course?.category ?? n.title
          const kind = !i?'hub':!n.course?'category':n.lesson===undefined?'course':'lesson'
          return <button key={n.id} className={'cg-dot cg-'+kind} title={n.title}
            style={{left:x+'%',top:y+'%',color:n.course?'#27f9fb':colors[groups.indexOf(name)%colors.length]??'#fff',
              zIndex:Math.round(scale*10), visibility:x<1||x>99||y<1||y>99?'hidden':'visible'}}
            aria-label={n.course?'Explore '+n.title:i?'Filter '+name:'Show all categories'}
            aria-pressed={n.course?i===selected:undefined}
            onClick={()=>n.course?select(n.id):choose(i && filter!==name?name:'')}>
            <i style={{transform:'scale('+scale+')'}}>{!i && n.title}</i>
            {!!i && <span>{n.title}</span>}
          </button>
        })}
      </div>
      <div className="cg-info" aria-live="polite">
        <small>{course.category} · #{course.id}</small>
        <h2>{course.title}</h2>
        <p>{course.instructor} · {course.enrolled?'Enrolled':tuition(course)}</p>
        <ol>{course.lessons.map((l,j)=><li key={j}>
          <button aria-pressed={active.course===course && active.lesson===j}
            onClick={()=>select(course.id+'-'+j)}>{l.title}</button>
        </li>)}</ol>
        <button className="cg-open" onClick={()=>open(course.id)}>Open course <ArrowUpRight/></button>
      </div>
    </> : <div className="cg-empty">
      <p>{courses.length?'No matching courses or lessons.':'No courses published yet.'}</p>
      {!!courses.length && <button onClick={()=>{choose('');search('')}}>Clear filters</button>}
    </div>}
    {!!filtered.length && <div className="cg-list" aria-label="Matching courses">
      {filtered.map(c=><button key={c.id} aria-pressed={c.id===course.id}
        onClick={()=>select(String(c.id))}>{c.title}</button>)}
    </div>}
  </section>
}
