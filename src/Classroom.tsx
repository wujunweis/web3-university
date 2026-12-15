import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, BookOpen, Box, ChevronRight, Crosshair, LoaderCircle, Map, Maximize2, Minimize2, MapPin, Minus, Pause, Play, Plus, Search, X } from 'lucide-react'
import type { Course } from './api'
import { Cover, short, tuition } from './Catalog'
import { defaultView, mountRoom, type Controls, type View } from './roomScene'
import { zones, start } from './roomWalk'
import './classroom.css'

type Props = { courses:Course[], open:(id:number)=>void, address?:string }

// Coordinates aligned to the four camera positions visible in the recording.
const places = {
  'Center aisle':start,
  'West lounge':{x:-23.5,z:22.2},
  'Fountain':{x:-10.1,z:7.9},
  'South garden':{x:1.3,z:23},
  'Art wall':{x:0,z:3.75},
}

function Portrait() {
  return <svg className="room-portrait" viewBox="0 0 16 16" aria-hidden="true" shapeRendering="crispEdges">
    <path fill="#509add" d="M2 16v-4h12v4z"/>
    <path fill="#83d1ff" d="M7 13h2v3H7z"/>
    <path fill="#aa5d38" d="M3 4h10v3h1v3h-2v2H4v-2H2V7h1z"/>
    <path fill="#272639" d="M3 2h2V1h6v1h2v1h1v4h-2V5H4v2H2V3h1zM5 7h2v2H5zM9 7h2v2H9z"/>
    <path fill="#753628" d="M7 10h2v1H7z"/>
  </svg>
}

export default function Classroom({courses,open,address}:Props) {
  const [search,setSearch] = useState('')
  const [state,setState] = useState<'loading'|'ready'|'fallback'>('loading')
  const [view,setView] = useState(defaultView)
  const [expanded,expand] = useState(false)
  const [motion,setMotion] = useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [zone,setZone] = useState(-1)
  const controls = useRef<Controls|null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const tag = useRef<HTMLSpanElement>(null)
  const highlight = useRef<HTMLDivElement>(null)
  const searchBox = useRef<HTMLInputElement>(null)
  const action = useRef<HTMLButtonElement>(null)
  const fallback = state==='fallback'
  const ready = state==='ready'
  const name = address ? short(address) : 'Guest'
  const listed = courses.filter(c=>[c.title,c.id,c.instructor,c.category].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  const area = ready && zones[zone]
  const guide = area && /kiosk|guide/i.test(area.name)
  const course = area && !guide && courses.length>0 && courses[zone%courses.length]

  useEffect(()=>{
    if (fallback || !canvas.current || !tag.current || !highlight.current) return
    try {
      controls.current = mountRoom({
        canvas:canvas.current,tag:tag.current,highlight:highlight.current,
        loaded:()=>setState('ready'),failed:()=>setState('fallback'),
        enter:setZone,interact:()=>action.current?.click(),
      })
    } catch { setState('fallback') }
    return ()=>{
      controls.current?.dispose()
      controls.current = null
    }
  },[fallback])

  useEffect(()=>{
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const changed = ()=>setMotion(!preference.matches)
    preference.addEventListener('change',changed)
    return ()=>preference.removeEventListener('change',changed)
  },[])
  useEffect(()=>{ controls.current?.setMotion(motion) },[motion,ready])

  useEffect(()=>{
    if (!expanded) return
    const leave = (event:KeyboardEvent)=>{ if (event.key==='Escape') expand(false) }
    document.addEventListener('keydown',leave)
    return ()=>document.removeEventListener('keydown',leave)
  },[expanded])

  function change(next:View) {
    controls.current?.setView(next)
    setView(next)
  }
  function reset() {
    controls.current?.reset()
    change(defaultView)
  }

  return <section className="room" data-expanded={expanded} aria-label="Campus classroom">
    <div className="room-map">
      {fallback ? <>
        <img src="/images/room.webp" alt="Overhead view of the classroom" className="room-preview"/>
        <div className="room-fallback">
          <span role="status">3D view unavailable. You can still open courses from the list.</span>
          <button onClick={()=>{ reset(); setZone(-1); setState('loading') }}>Retry 3D</button>
        </div>
      </> : <>
        <canvas ref={canvas} tabIndex={0} aria-label="3D classroom" aria-describedby="room-help"/>
        <div ref={highlight} hidden className="room-area"/>
        <span ref={tag} className="room-tag" hidden={!ready}><i/>{name}</span>
        {!ready && <div className="room-loading" role="status">
          <Portrait/><span><LoaderCircle className="spin"/>Entering classroom…</span>
        </div>}
        {ready && <div className="room-prompt" aria-live="polite">
          {course ? <button ref={action} onClick={()=>open(course.id)}>
            <span><small>{area.name} · Private area</small>{course.title}</span><kbd>X</kbd><ArrowUpRight/>
          </button> : guide ? <button ref={action} onClick={()=>searchBox.current?.focus()}>
            <BookOpen/>Find a course<kbd>X</kbd>
          </button> : <span>Click to walk <b>·</b> WASD or arrow keys</span>}
        </div>}
      </>}
      {ready && <button className="room-motion" onClick={()=>setMotion(!motion)}
        title={motion?'Pause animations':'Play animations'} aria-label={motion?'Pause animations':'Play animations'}>
        {motion?<Pause/>:<Play/>}
      </button>}
      {ready && <label className="room-places"><MapPin/>
        <select aria-label="Jump to a classroom location" value="" onChange={event=>{
          const wall = event.target.value==='Art wall'
          controls.current?.reset(places[event.target.value as keyof typeof places],wall)
          change(wall ? {angled:true,overview:false,zoom:2} : defaultView)
          canvas.current?.focus({preventScroll:true})
        }}>
          <option value="" disabled>Jump to</option>
          {Object.keys(places).map(name=><option key={name}>{name}</option>)}
        </select>
      </label>}
      <span id="room-help" className="room-sr">Click or tap the floor to move, or use WASD and the arrow keys. Press X at a table to open its course or at a kiosk to search courses.</span>
    </div>

    <aside className="room-list" aria-label="Classroom courses">
      <div className="room-heading"><h1>Classroom</h1><BookOpen/></div>
      <div className="room-search">
        <Search/>
        <input type="search" ref={searchBox} placeholder="Search courses" aria-label="Search classroom courses"
          value={search} onChange={e=>setSearch(e.target.value)}/>
        {search && <button aria-label="Clear classroom search" onClick={()=>{setSearch('');searchBox.current?.focus()}}><X/></button>}
      </div>
      <h2>Courses <span>{listed.length}</span></h2>
      <div className="room-results">
        {listed.map(c=><button key={c.id} aria-label={'Open '+c.title} onClick={()=>open(c.id)}
          className={course && course.id===c.id ? 'room-active' : undefined}>
          <Cover course={c}/>
          <span>{c.title}<small>#{c.id} · {c.certificate ? 'Certified' : c.enrolled ? 'Enrolled' :
            address?.toLowerCase()===c.address.toLowerCase() ? 'Teaching' : tuition(c)}</small></span>
          <ChevronRight/>
        </button>)}
        {!listed.length && <p>{search ? 'No courses found.' : 'No courses published yet.'}</p>}
      </div>
    </aside>

    <div className="room-bar">
      <div className="room-me"><Portrait/><span>{name}<small><i/>Local session</small></span></div>
      {ready && <div className="room-tools" role="group" aria-label="Classroom view">
        <button title="Show the entire classroom" aria-label="Overview" aria-pressed={view.overview}
          onClick={()=>change({...view,overview:!view.overview})}><Map/><span>Overview</span></button>
        <button title="Change the camera angle" aria-label="Angle view" aria-pressed={view.angled}
          onClick={()=>change({...view,angled:!view.angled})}><Box/><span>Angle view</span></button>
        <button title="Zoom out" aria-label="Zoom out" disabled={view.overview || view.zoom<=.75}
          onClick={()=>change({...view,zoom:view.zoom-.25})}><Minus/></button>
        <button title="Zoom in" aria-label="Zoom in" disabled={view.overview || view.zoom>=2}
          onClick={()=>change({...view,zoom:view.zoom+.25})}><Plus/></button>
        <button title="Return to the entrance" aria-label="Reset view and position" onClick={reset}><Crosshair/></button>
      </div>}
      <button className="room-expand" title={expanded?'Exit full window (Esc)':'Full window'}
        aria-label={expanded?'Exit full window':'Full window'} onClick={()=>expand(!expanded)}>
        {expanded?<Minimize2/>:<Maximize2/>}
      </button>
    </div>
  </section>
}
