import { Euler, Vector3 } from 'three'
import type { Course } from './api'

interface Node {
  id: string
  title: string
  parent: number
  point: Vector3
  color: string
  course?: Course
  lesson?: number
}

export const initialView = { rotation:0, tilt:0, zoom:1 }
export const clampTilt = (tilt:number) => Math.max(-.75, Math.min(.75, tilt))
const palette = ['#a78bfa', '#fbbf24', '#34d399']
export function branchColor(index:number) {
  return palette[index % palette.length]
}

const polar = (r:number, angle:number, z:number) => new Vector3(Math.cos(angle)*r, Math.sin(angle)*r, z)

// Keep the subject hues fixed when narrowing the catalog. Lessons orbit their own course.
export function layout(courses:Course[], categories:string[]) {
  const nodes:Node[] = [{id:'root', title:'WJW', parent:-1, point:new Vector3(), color:'#e7efff'}]
  const groups = categories.map(title=>({ title, courses:courses.filter(c=>c.category===title) }))
    .filter(group=>group.courses.length)
  groups.forEach(({ title, courses:group },g)=>{
    const color = branchColor(categories.indexOf(title))
    const sector = 2*Math.PI/groups.length
    const isolated = groups.length===1
    const angle = isolated ? -Math.PI/2 : groups.length===2 ? Math.PI*g : Math.PI/2+(g+1)*sector
    const parent = nodes.length
    if (isolated) nodes[0].point.y = .27
    nodes.push({ id:'category-'+title, title, parent:0, point:isolated ? new Vector3() : polar(.18,angle,0), color })
    const step = isolated ? Math.min(1.75,3.6/group.length) : sector*.9/group.length
    group.forEach((course,i)=>{
      const a = angle + ((group.length-1)/2-i)*step
      const index = nodes.length
      const point = polar(isolated ? .34 : .36, a, Math.sin(index*2.3)*.055)
      nodes.push({ id:String(course.id), title:course.title, parent, point, color, course })
      course.lessons.forEach((lesson,j)=>{
        const arc = (j - (course.lessons.length-1)/2) * Math.min(1, 3.4/course.lessons.length, 3*step/course.lessons.length)
        nodes.push({ id:course.id+'-'+j, title:lesson.title, parent:index, color, course, lesson:j,
          point:point.clone().add(polar(.097, a+arc, Math.sin(j)*.024)) })
      })
    })
  })
  return nodes
}

// Spin in the display plane and limit the depth axis so a drag can't collapse all branches into one line.
export function project(nodes:Node[], selected:number, view:typeof initialView, width:number, height:number) {
  const spin = new Euler(view.tilt,0,view.rotation)
  const focus = nodes[selected].point.clone().applyEuler(spin).multiplyScalar(1-1/view.zoom)
  const active = nodes[selected].course
  return nodes.map(({point, parent, color, course, title})=>{
    const pos = point.clone().applyEuler(spin).sub(focus)
    const scale = view.zoom/(1-pos.z*.26)
    const x = width*(.5+pos.x*scale)
    const y = height*(.5+pos.y*scale)
    return { x,y,parent,color,highlight:course===active || title===active?.category,
      visible:x>=6 && x<=width-6 && y>=6 && y<=height-6 }
  })
}

interface Rect { x:number, y:number, w:number, h:number }

const alternatives = [
  [.5,1],[-.5,1],[.5,-1],[-.5,-1],[1,.5],[-1,.5],[1,-.5],[-1,-.5],
  [1,1],[-1,1],[1,-1],[-1,-1],[0,1.55],[0,-1.55],[.5,1.55],[-.5,1.55],[.5,-1.55],[-.5,-1.55],
  [0,2],[0,-2],[-.5,2],[.5,2],[-.5,-2],[.5,-2],
]
const beside = [[1,0],[-1,0],[0,1],[0,-1],...alternatives]
const aboveOrBelow = [[0,1],[0,-1],[1,0],[-1,0],...alternatives]

// Use the actual rendered font metrics. Reserve all planets first, then fit captions in priority order.
export function placeLabels(orbit:HTMLElement, points:ReturnType<typeof project>, selected:number, hovered:number) {
  const dots = Array.from(orbit.querySelectorAll<HTMLElement>('.cg-dot'))
  const width = orbit.clientWidth
  const height = orbit.clientHeight
  const reserved:Rect[] = []
  const labels = dots.flatMap((dot,i)=>{
    const { x,y,visible,parent } = points[i]
    const radius = dot.querySelector('i')!.offsetWidth/2 + (selected===i ? 9 : 3)
    if (visible) reserved.push({x:x-radius,y:y-radius,w:radius*2,h:radius*2})
    const label = dot.querySelector('span')
    if (!label) return []
    const lesson = points[parent].parent > 0
    const priority = i===hovered ? 0 : i===selected ? 1 : parent===0 ? 2 : lesson ? 4 : 3
    const vertical = Math.abs(x-points[parent].x) < Math.abs(y-points[parent].y)*.45
    return [{ x,y,visible,radius,label,priority,vertical,w:label.offsetWidth,h:label.offsetHeight }]
  })
  for (const { x,y,visible,radius,label,priority,vertical,w,h } of labels.sort((a,b)=>a.priority-b.priority)) {
    label.style.visibility = 'hidden'
    if (!visible || priority===4) continue
    const dx = radius+5+w/2
    const dy = radius+5+h/2
    // Start perpendicular to the link. Search closer slots before moving farther from the dot.
    for (const [sx,sy] of vertical ? beside : aboveOrBelow) {
      const left = Math.max(4, Math.min(x+dx*sx-w/2, width-w-4))
      const top = y+dy*sy-h/2
      if (top<2 || top+h>height-2 || reserved.some(r=>
        left<r.x+r.w+2 && r.x<left+w+2 && top<r.y+r.h+2 && r.y<top+h+2)) continue
      label.style.left = 'calc(50% + '+(left-x)+'px)'
      label.style.top = 'calc(50% + '+(top-y)+'px)'
      label.style.visibility = 'visible'
      reserved.push({ x:left,y:top,w,h })
      break
    }
  }
}
