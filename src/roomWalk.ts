import layout from './room-map.json'

export type Position = { x:number, z:number }
type Zone = Position & { name:string, width:number, depth:number }
export const zones:Zone[] = layout.zones
export const start = { x:-2, z:10 }

export function canStand(x:number, z:number) {
  const margin = 0.15
  return layout.bounds.some(([left,top,right,bottom]) => x >= left && z >= top && x <= right && z <= bottom) &&
    !layout.obstacles.some(([cx,cz,w,d]) => Math.abs(x-cx) < w/2+margin && Math.abs(z-cz) < d/2+margin)
}

export function zoneAt({x,z}:Position) {
  return zones.findIndex(zone => Math.abs(zone.x-x) <= zone.width/2 && Math.abs(zone.z-z) <= zone.depth/2)
}

// A small navigation grid is built on the first click. Walking to a desk or a wall
// stops at the nearest reachable tile, including when another desk blocks the route.
const step = .25
const left = Math.min(...layout.bounds.map(b=>b[0]))
const top = Math.min(...layout.bounds.map(b=>b[1]))
const width = Math.ceil((Math.max(...layout.bounds.map(b=>b[2]))-left)/step)+1
const rows = Math.ceil((Math.max(...layout.bounds.map(b=>b[3]))-top)/step)+1
const indexOf = (x:number,z:number) => Math.round((z-top)/step)*width+Math.round((x-left)/step)
const point = (index:number) => ({ x:left+(index%width)*step, z:top+Math.floor(index/width)*step })
let floor:Uint8Array | undefined

export function route(from:Position, to:Position) {
  floor ??= Uint8Array.from({length:width*rows}, (_,i)=>{
    const {x,z} = point(i)
    return Number(canStand(x,z))
  })
  const queue = new Int32Array(floor.length)
  const parent = new Int32Array(floor.length).fill(-1)
  const startIndex = indexOf(from.x,from.z)
  queue[0] = parent[startIndex] = startIndex
  let length = 1
  let closest = startIndex
  let best = Infinity
  const moves = [1,-1,width,-width,width+1,width-1,-width+1,-width-1]
  for (let head=0; head<length; head++) {
    const current = queue[head]
    const {x,z} = point(current)
    const distance = (to.x-x)**2 + (to.z-z)**2
    if (distance < best) {
      closest = current
      best = distance
      if (distance < step**2/4) break
    }
    for (const move of moves) {
      const next = current+move
      const dx = (next%width)-(current%width)
      if (!floor[next] || parent[next] !== -1 || Math.abs(dx)>1) continue
      if (Math.abs(move)>1 && dx && !(floor[current+dx] && floor[next-dx])) continue
      parent[next] = current
      queue[length++] = next
    }
  }
  const path:Position[] = []
  for (let cursor=closest; cursor!==startIndex; cursor=parent[cursor]) path.push(point(cursor))
  return path.reverse()
}
