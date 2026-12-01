import { useId, useMemo } from 'react'
import type { ArtworkProps } from '../types'
import { Compass, House, Tree } from './illustrations'

type Point = { x: number; y: number }
function distanceToEdge(point: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy
  const t = length ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length)) : 0
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy)
}

function Grass() {
  return <g fill="#8ca65f" stroke="#657d4a" strokeWidth=".015" strokeLinejoin="round">
    <path d="M-.25.13q-.1-.35.06-.38l.02.34q.04-.4.19-.42l-.1.41q.13-.22.25-.2l-.15.25Z" />
    <path d="M-.29.14h.55" fill="none" stroke="#bdaf72" />
  </g>
}

function Mountain() {
  return <g stroke="#354d55" strokeWidth="2" strokeLinejoin="round">
    <path d="m-35 22 25-53 34 52Z" fill="#3589a4" />
    <path d="m-10-31 13 20-10-2-10 5Z" fill="#fff0c5" />
    <path d="M-7 22 18-21 45 22Z" fill="#e27666" />
    <path d="m18-21 10 16-8-3-7 2Z" fill="#f5dca4" />
  </g>
}

function SeaDetail({ kind }: { kind: number }) {
  if (kind === 0) return <g stroke="#224c53" strokeWidth="2" strokeLinejoin="round">
    <path d="M-37 18q33 28 72-1Z" fill="#e16b58" /><path d="M0-40V16h-29Z" fill="#ffedb9" />
    <path d="m5-31 27 43H5Z" fill="#e9b55b" /><path d="M-42 32q42 9 83-2m-71 14h58" stroke="#bce2cc" fill="none" />
    <path d="M0-40v-10l13 6-13 3" fill="#e87152" />
  </g>
  if (kind === 1) return <g stroke="#254c52" strokeWidth="2" strokeLinejoin="round">
    <path d="m-33 10 12-29 17-8L13-6l12-3 13 22Z" fill="#a2a796" />
    <path d="m-21-19 9 12-5 17M-4-27 3-10l-2 17m24-16-2 20" fill="none" />
    <path d="M-45 19q45 13 91-1m-76 13h59" stroke="#c6e7c9" fill="none" />
  </g>
  return <g fill="#fff0bf" stroke="#e9cf95" strokeWidth="1.5">
    <path d="M-57 12q-1-18 17-18 3-25 27-27Q16-51 26-21q27-15 38 11 19 0 21 22Z" />
    <path d="M-38 4q13-12 30-7M-9-26q17-13 27 0m-1 29q21-15 40-7" fill="none" />
  </g>
}

export default function BoardWorld({ tiles, edges }: Extract<ArtworkProps, { scene: 'board' }>) {
  const id = useId()
  const drawing = useMemo(() => {
    const lookup = new Map(tiles.map(tile => [tile.id, tile]))
    const links = edges.map(edge => [lookup.get(edge.source)!, lookup.get(edge.target)!])
    const route = links.map(([a, b]) => `M${a.x} ${a.y}L${b.x} ${b.y}`).join(' ')
    const clear = (point: Point, tileDistance: number, edgeDistance: number) =>
      tiles.every(tile => Math.hypot(point.x - tile.x, point.y - tile.y) > tileDistance) &&
      links.every(([a, b]) => distanceToEdge(point, a, b) > edgeDistance)
    const occupied: Point[] = []
    const towns = tiles.filter((_, i) => i % 4 === 0).slice(0, 65).flatMap((tile, i) => {
      for (const [dx, dy] of [[1.7, 1.25], [-1.7, -1.25], [1.65, -1.4], [-1.65, 1.4]]) {
        const point = { x: tile.x + dx, y: tile.y + dy }
        if (clear(point, 1.55, 1.05) && occupied.every(other => Math.hypot(point.x - other.x, point.y - other.y) > 1.7)) {
          occupied.push(point)
          return [{ ...point, kind: i % 4 }]
        }
      }
      return []
    })
    const grasses = links.filter((_, i) => i % 2 === 0).flatMap(([a, b], i) => {
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const side = i % 2 ? -1 : 1
      const point = { x: (a.x + b.x) / 2 - (b.y - a.y) / length * 1.15 * side,
        y: (a.y + b.y) / 2 + (b.x - a.x) / length * 1.15 * side }
      return clear(point, 1, .7) && occupied.every(other => Math.hypot(point.x - other.x, point.y - other.y) > 1) ? [point] : []
    })
    const sea = links.filter((_, i) => i % 11 === 0).flatMap(([a, b], i) => {
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const side = i % 2 ? -1 : 1
      const point = { x: a.x - (b.y - a.y) / length * 3.8 * side, y: a.y + (b.x - a.x) / length * 3.8 * side }
      return clear(point, 3.2, 3.1) ? [{ ...point, kind: i % 3 }] : []
    })
    const trails = links.filter((_, i) => i % 5 === 0).map(([a, b], i) => {
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const nx = -(b.y - a.y) / length * (i % 2 ? -1.1 : 1.1), ny = (b.x - a.x) / length * (i % 2 ? -1.1 : 1.1)
      return `M${a.x + nx} ${a.y + ny}Q${(a.x + b.x) / 2 + nx * 1.3} ${(a.y + b.y) / 2 + ny * 1.3} ${b.x + nx} ${b.y + ny}`
    }).join(' ')
    const beach = links.flatMap(([a, b]) => {
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
      return [-1, 1].flatMap(side => {
        const nx = -(b.y - a.y) / length * 2.08 * side, ny = (b.x - a.x) / length * 2.08 * side
        // Keep shoreline marks on the outside of the merged island, away from junction interiors.
        const points = [0, .5, 1].map(t => ({ x: a.x + (b.x - a.x) * t + nx, y: a.y + (b.y - a.y) * t + ny }))
        return points.every(point => links.every(([u, v]) => distanceToEdge(point, u, v) > 1.98))
          ? [`M${a.x + nx} ${a.y + ny}L${b.x + nx} ${b.y + ny}`] : []
      })
    }).join(' ')
    return { route, towns, grasses, sea, trails, beach }
  }, [tiles, edges])
  const start = tiles.find(tile => tile.type === 'start')
  return <g className="atlas-world" aria-hidden="true" pointerEvents="none">
    <defs>
      <pattern id={`${id}-sand`} width="1.6" height="1.6" patternUnits="userSpaceOnUse">
        <rect width="1.6" height="1.6" fill="#ffedbf" />
        {Array.from({ length: 28 }, (_, i) => <circle key={i} cx={(i * .618 % 1) * 1.6} cy={(i * .381 % 1) * 1.6}
          r={i % 3 ? '.009' : '.016'} fill={i % 2 ? '#c29c60' : '#fff9dc'} opacity={i % 2 ? '.4' : '.75'} />)}
        <path d="M.13.8l.04-.04m.9.48.06-.015m-.5-.8.035.02" fill="none" stroke="#bc9b61" strokeWidth=".012" opacity=".4" />
      </pattern>
    </defs>
    <path className="atlas-coast-depth" d={drawing.route} />
    <path className="atlas-coast" d={drawing.route} />
    <path className="atlas-shore" d={drawing.route} />
    <path className="atlas-dune" d={drawing.route} />
    <path className="atlas-land" d={drawing.route} stroke={`url(#${id}-sand)`} />
    <path className="atlas-beach-marks" d={drawing.beach} />
    <path className="atlas-wander-trails" d={drawing.trails} />
    {drawing.grasses.map((point, i) => <g key={i} transform={`translate(${point.x} ${point.y}) rotate(${i % 3 * 13 - 13})`}><Grass /></g>)}
    {drawing.towns.map((spot, i) => <g key={i} className="atlas-map-detail" transform={`translate(${spot.x} ${spot.y}) scale(.019)`}>
      {spot.kind === 0 ? <g transform="translate(-12 15)"><House x={0} y={0} /><House x={27} y={27} tone="#9374b7" /></g> :
        spot.kind === 1 ? <g transform="translate(0 13)"><Tree x={-21} y={12} /><Tree x={9} y={-9} tone="#3d8d69" /><Tree x={33} y={17} /></g> :
          spot.kind === 2 ? <g fill="none" stroke="#8d64b0" strokeWidth="4"><ellipse rx="30" ry="17" /><ellipse rx="20" ry="11" /><ellipse rx="9" ry="5" /></g> : <Mountain />}
    </g>)}
    {drawing.sea.map((spot, i) => <g key={i} className="atlas-sea-detail" transform={`translate(${spot.x} ${spot.y}) scale(.022)`}><SeaDetail kind={spot.kind} /></g>)}
    {start && <g transform={`translate(${start.x - 3.3} ${start.y - 2.8}) scale(.016)`}><Compass x={0} y={0} /></g>}
    <path className="atlas-rope-shadow" d={drawing.route} />
    <path className="atlas-rope" d={drawing.route} />
  </g>
}
