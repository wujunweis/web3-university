import { useState } from 'react'
import { ArrowRight, BookOpen, Check, ChevronDown, Clock3, Search, SlidersHorizontal, X, Upload, ArrowUpRight, Code2, Layers, Coins, Orbit, Box } from 'lucide-react'
import type { Course } from './api'

export const minutes = (c: Course) => c.lessons.reduce((n, l) => n + l.minutes, 0)
export const tuition = (c: Pick<Course,'price'|'currency'>) => c.price + ' ' + (c.currency ?? 'YD')
export const short = (s: string) => s.slice(0, 6) + '…' + s.slice(-4)
export const categories = ['Foundations', 'Development', 'DeFi']
export const levels = ['Beginner', 'Intermediate', 'Advanced']

export function Cover({ course }: { course: Course }) {
  return <img className="cover" alt="" src={course.cover} referrerPolicy="no-referrer"
    onError={e => { e.currentTarget.src = '/images/ether.svg' }} />
}

export function Courses({ courses, open }: { courses: Course[], open: (id:number) => void }) {
  return <div className="cards">{courses.map(c =>
    <button className="card" key={c.id} onClick={() => open(c.id)} aria-label={c.title}>
      <div className="thumb"><Cover course={c}/><span className="level">{c.level}</span></div>
      <div className="cardbody">
        <div className="kicker">{c.category}</div>
        <h3>{c.title}</h3>
        <p className="by">{c.instructor}</p>
        <div className="cardfoot"><span><BookOpen/>{c.lessons.length} {c.lessons.length === 1 ? 'lesson' : 'lessons'}</span>
          <span><Clock3/>{minutes(c)} min</span>
          <strong>{c.certificate ? <><Check/> Certified</> : c.enrolled ? c.completed.length + '/' + c.lessons.length + ' done' : tuition(c)}</strong>
        </div>
        {c.enrolled && <progress max={c.lessons.length} value={c.completed.length} aria-label="Lessons finished"/>}
      </div>
    </button>
  )}</div>
}

const featureCards = [
  { title:'Foundations', icon:Layers, text:'Wallets, signatures and your first Ethereum transaction.' },
  { title:'Development', icon:Code2, text:'Write smart contracts and connect them to a React app.' },
  { title:'DeFi', icon:Coins, text:'Learn how liquidity pools and token swaps work.' },
  { title:'Course graph', icon:Orbit, text:'Trace the links between subjects, courses and lessons.' },
]

export function Catalog({ courses, open, library, connect, enter }: {
  enter:(page:'Graph'|'Classroom'|'Teach')=>void
  courses: Course[], open:(id:number)=>void, library:boolean, connect?:()=>void
}) {
  const [text, search] = useState('')
  const [category, pick] = useState('All courses')
  const [sort, order] = useState('')
  const filtered = courses.filter(c => library ? c.enrolled :
    (category === 'All courses' || c.category === category) &&
    [c.title,c.instructor,c.description,c.category,c.id,c.currency].join(' ').toLowerCase().includes(text.toLowerCase().trim()))
  const workshop = filtered.find(c=>c.id===107 && c.currency==='WJW')
  if (sort === 'price') filtered.sort((a,b) => a.price - b.price)
  if (sort === 'duration') filtered.sort((a,b) => minutes(a) - minutes(b))
  return <>
    {library ? <div className="page-head"><h1>My learning</h1><p>Resume your lessons and view your certificates.</p>
      {!connect && <div className="progress-summary">
        <div>Enrolled<strong>{filtered.length}</strong></div>
        <div>Lessons finished<strong>{filtered.reduce((n,c)=>n+c.completed.length,0)}</strong></div>
        <div>Certificates<strong>{filtered.filter(c=>c.certificate).length}</strong></div>
      </div>}</div> :
      <div className="discovery">
        <div className="find-course">
          <div className="search"><Search/><input aria-label="Search courses" value={text}
            onChange={e=>search(e.target.value)} placeholder="Course, instructor or ID" />
            {text && <button aria-label="Clear search" onClick={()=>search('')}><X/></button>}
          </div>
          <button className="primary" onClick={()=>enter('Teach')}><Upload/>Publish course</button>
        </div>
        <div className="subject-tabs" aria-label="Categories">
          {['All courses',...categories].map(name=><button key={name} aria-pressed={category===name}
            onClick={()=>pick(name)}>{name}</button>)}
        </div>
        {category==='All courses' && !text.trim() && <>
          {workshop && <button className="wjw-feature" onClick={()=>open(workshop.id)} aria-label="Open WJW workshop">
            <span className="wjw-coin" aria-hidden="true">W</span>
            <span><b>{workshop.title}</b><small>Course #{workshop.id} · {workshop.instructor} · {tuition(workshop)}</small></span>
            <span>{workshop.enrolled?'Continue':'View course'}<ArrowRight/></span>
          </button>}
          <h1>Featured collections</h1>
          <div className="features">
            {featureCards.map(({title,text,icon:Icon})=>
              <button key={title} className="collection" onClick={()=>title==='Course graph'?enter('Graph'):pick(title)}>
                <b><Icon/>{title}</b>
                <span>{text}</span>
                <small>{title==='Course graph'?'Open graph':'Browse courses'}<ArrowUpRight/></small>
              </button>)}
            <button className="collection hall" onClick={()=>enter('Classroom')}>
              <b><Box/>3D classroom</b>
              <span>Walk the hall and pick a course at a study table.</span>
              <img src="/images/hall.webp" alt=""/>
              <small>Enter classroom<ArrowUpRight/></small>
            </button>
          </div>
        </>}
      </div>}
    {library && connect ? <div className="empty"><BookOpen/><h2>Sign in to see your courses</h2>
      <button className="primary" onClick={connect}>Connect wallet<ArrowRight/></button></div> : <>
      {!library && <div className="toolbar">
        <h2>{text.trim() ? 'Search results' : category} <small>{filtered.length} {filtered.length===1?'course':'courses'}</small></h2>
        <label className="sort"><SlidersHorizontal/><select aria-label="Sort courses" value={sort} onChange={e=>order(e.target.value)}>
          <option value="">Featured</option><option value="price">Lowest price</option><option value="duration">Shortest first</option>
        </select><ChevronDown/></label>
      </div>}
      {filtered.length ? <Courses courses={filtered} open={open}/> :
        <div className="empty"><BookOpen/><h2>{library ? 'No courses yet' : 'No courses match that search'}</h2>
          <button className="soft" onClick={()=>{ if (library) open(0); else { search(''); pick('All courses') } }}>
            {library ? 'Explore courses' : 'Clear filters'}</button></div>}
    </>}
  </>
}
