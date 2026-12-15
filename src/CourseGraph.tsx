import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight, Check, Clock3, Code2, Coins, GraduationCap, Layers, List, Minus,
  MousePointer2, Orbit, Pause, Play, Plus, RotateCcw, Search, X,
} from 'lucide-react'
import type { Course } from './api'
import { Cover, categories, minutes, tuition } from './Catalog'
import { GraphParticles } from './GraphParticles'
import { branchColor, clampTilt, initialView, layout, placeLabels, project } from './graphLayout'
import './course-graph.css'

const subjects = [Layers, Code2, Coins]
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

export default function CourseGraph({ courses, open }:{courses:Course[], open:(id:number)=>void}) {
  const [text, search] = useState('')
  const [filter, setFilter] = useState('')
  const [selection, select] = useState('')
  const [view, setView] = useState(initialView)
  const [motion, setMotion] = useState(!reducedMotion.matches)
  const [hovered, hover] = useState('')
  const [list, showList] = useState(false)
  const [size, resize] = useState({ width:760, height:510 })
  const orbit = useRef<HTMLDivElement>(null)
  const drag = useRef<{x:number,y:number,rotation:number,tilt:number}|undefined>(undefined)
  const groups = useMemo(()=>[...new Set(courses.map(c=>c.category))],[courses])
  const palette = useMemo(()=>[...new Set([...categories,...groups])],[groups])
  const colorFor = (name:string) => branchColor(palette.indexOf(name))
  const filtered = useMemo(()=>courses.filter(c=>(!filter || filter===c.category) &&
    [c.title,c.instructor,c.id,c.category,...c.lessons.map(l=>l.title)].join(' ').toLowerCase()
      .includes(text.trim().toLowerCase())),[courses,filter,text])
  const nodes = useMemo(()=>layout(filtered,palette),[filtered,palette])
  const selected = Math.max(0,nodes.findIndex(n=>n.id===(selection || String(filtered[0]?.id))))
  const active = nodes[selected]
  const course = active.course ?? filtered[0]
  const points = useMemo(()=>project(nodes,selected,view,size.width,size.height),[nodes,selected,view,size])
  const hasCourse = Boolean(course)

  useEffect(()=>{
    function update() { setMotion(!reducedMotion.matches) }
    reducedMotion.addEventListener('change',update)
    return ()=>reducedMotion.removeEventListener('change',update)
  },[])
  useLayoutEffect(()=>{
    const el = orbit.current
    if (!el) return
    function measure() {
      if (el) resize({width:el.clientWidth, height:el.clientHeight})
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    document.fonts.addEventListener('loadingdone',measure)
    return ()=>{
      document.fonts.removeEventListener('loadingdone',measure)
      observer.disconnect()
    }
  },[hasCourse])
  useLayoutEffect(()=>{
    if (orbit.current) placeLabels(orbit.current,points,selected,nodes.findIndex(n=>n.id===hovered))
  },[points,selected,nodes,hovered])

  function reset() {
    select('')
    hover('')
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
    <div className="cg-search">
      <h1><Orbit/>Course graph</h1>
      <label><Search/><input type="search" aria-label="Search courses and lessons" placeholder="Search courses and lessons"
        value={text} onChange={e=>{search(e.target.value);reset()}}/></label>
    </div>
    <div className="cg-filter">
      <button aria-pressed={!filter} onClick={()=>choose('')}>All · {courses.length}</button>
      {groups.map(name=><button key={name} aria-pressed={filter===name}
        onClick={()=>choose(name===filter?'':name)}>
        <i style={{color:colorFor(name)}}/>{name} · {courses.filter(c=>c.category===name).length}
      </button>)}
    </div>
    {course ? <>
      <div className="cg-orbit" ref={orbit} tabIndex={0} role="group" aria-label="Rotate graph with arrow keys"
        onPointerDown={e=>{
          if ((e.target as HTMLElement).closest('button') || e.button!==0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = {x:e.clientX, y:e.clientY, rotation:view.rotation, tilt:view.tilt}
        }}
        onPointerMove={e=>{
          const start = drag.current
          if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return
          setView({...view, rotation:start.rotation+(e.clientX-start.x)*.007, tilt:clampTilt(start.tilt+(e.clientY-start.y)*.006)})
        }}
        onLostPointerCapture={()=>{drag.current = undefined}}
        onKeyDown={e=>{
          const k = e.key
          if (!k.startsWith('Arrow')) return
          e.preventDefault()
          setView({...view, rotation:view.rotation+(k==='ArrowLeft'?-.18:k==='ArrowRight'? .18:0),
            tilt:clampTilt(view.tilt+(k==='ArrowUp'?-.18:k==='ArrowDown'? .18:0))})
        }}>
        <svg className="cg-lines" aria-hidden="true" viewBox={'0 0 '+size.width+' '+size.height}>
          {points.map(({x,y,parent,color,highlight},i)=>{
            if (parent<0) return null
            const from = points[parent]
            const cx = (from.x+x)/2-(y-from.y)*.09
            const cy = (from.y+y)/2+(x-from.x)*.09
            const d = 'M'+from.x+' '+from.y+' Q'+cx+' '+cy+' '+x+' '+y
            const lesson = nodes[i].lesson!==undefined
            return <g key={nodes[i].id} stroke={color} opacity={highlight ? 1 : lesson ? .46 : .74}>
              {!lesson && <path d={d} strokeWidth={6} opacity=".085"/>}
              <path d={d} strokeWidth={lesson ? .85 : 1.3} opacity=".86"/>
            </g>
          })}
        </svg>
        <GraphParticles {...size} points={points} motion={motion} rotation={view.rotation} tilt={view.tilt}/>
        {nodes.map((n,i)=>{
          const {x,y,visible,color} = points[i]
          const kind = !i?'hub':!n.course?'category':n.lesson===undefined?'course':'lesson'
          const Icon = subjects[categories.indexOf(n.title)] ?? Layers
          return <button key={n.id} className={'cg-dot cg-'+kind} title={n.title}
            style={{left:x, top:y, color, visibility:visible?'visible':'hidden'}}
            aria-label={n.course?'Explore '+n.title:i?'Filter '+n.title:'Show all categories'}
            aria-pressed={n.course?i===selected:undefined}
            onMouseEnter={()=>hover(n.id)} onMouseLeave={()=>hover('')}
            onFocus={()=>hover(n.id)} onBlur={()=>hover('')}
            onClick={()=>n.course?select(n.id):choose(i && filter!==n.title?n.title:'')}>
            <i>{!i ? n.title : kind==='category' && <Icon/>}</i>
            {!!i && <span>{n.title}</span>}
          </button>
        })}
      </div>
      <div className="cg-tools">
        <div className="cg-controls">
          <button onClick={()=>zoom(-.25)} disabled={view.zoom===1} aria-label="Zoom out"><Minus/></button>
          <span>{view.zoom*100}%</span>
          <button onClick={()=>zoom(.25)} disabled={view.zoom===2.5} aria-label="Zoom in"><Plus/></button>
          <button onClick={reset} aria-label="Reset view" title="Reset view"><RotateCcw/></button>
          <button onClick={()=>setMotion(!motion)} aria-label={motion?'Pause animations':'Play animations'}
            title={motion?'Pause animations':'Play animations'}>{motion?<Pause/>:<Play/>}</button>
        </div>
        <p><MousePointer2/>Drag to rotate</p>
        <button className="cg-toggle" aria-expanded={list} onClick={()=>showList(!list)}>
          {list?<X/>:<List/>}Course list
        </button>
      </div>
      {list && <div className="cg-list" aria-label="Matching courses">
        {filtered.map(c=><button key={c.id} aria-pressed={c.id===course.id}
          onClick={()=>select(String(c.id))}><i style={{color:colorFor(c.category)}}/>{c.title}</button>)}
      </div>}
      <div className="cg-info" aria-live="polite">
        <Cover course={course}/>
        <div className="cg-meta">
          <small><i style={{color:colorFor(course.category)}}/>{course.category} · #{course.id}</small>
          <h2>{course.title}</h2>
          <p><GraduationCap/>{course.instructor}<Clock3/>{minutes(course)} min</p>
        </div>
        <div className="cg-outline">Lessons <span>{course.lessons.length}</span></div>
        <ol>{course.lessons.map((l,j)=><li key={j}>
          <button aria-pressed={active.course===course && active.lesson===j}
            onClick={()=>select(course.id+'-'+j)}>
            <span aria-hidden="true">{course.completed.includes(j)?<Check/>:String(j+1).padStart(2,'0')}</span>
            {l.title}
          </button>
        </li>)}</ol>
        <div className="cg-price"><strong>{course.enrolled?'Enrolled':tuition(course)}</strong>
          <button className="cg-open" onClick={()=>open(course.id)}>Open course <ArrowUpRight/></button>
        </div>
      </div>
    </> : <div className="cg-empty">
      <p>{courses.length?'No matching courses or lessons.':'No courses published yet.'}</p>
      {!!courses.length && <button onClick={()=>{choose('');search('')}}>Clear filters</button>}
    </div>}
  </section>
}
