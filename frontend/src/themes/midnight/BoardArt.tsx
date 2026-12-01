import { useId, useMemo } from 'react'
import type { ArtworkProps } from '../types'
import type { ChallengeShape } from '../../socket'
import { categoryShapePaths } from '../../challengeShapes'
import { Bloodstain, Eye, Fingerprint } from './marks'

type Point = { x: number; y: number }
function segmentDistance(point: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy)
}

export function CrimeMap({ tiles, edges }: Extract<ArtworkProps, { scene: 'board' }>) {
  const id = useId()
  const scene = useMemo(() => {
    const lookup = new Map(tiles.map(tile => [tile.id, tile])), degree = new Map(tiles.map(tile => [tile.id, 0]))
    const links = edges.map(edge => {
      degree.set(edge.source, degree.get(edge.source)! + 1)
      degree.set(edge.target, degree.get(edge.target)! + 1)
      return [lookup.get(edge.source)!, lookup.get(edge.target)!]
    })
    const route = links.map(([a, b]) => `M${a.x} ${a.y}L${b.x} ${b.y}`).join(' ')
    const rooms = tiles.filter((tile, i) => degree.get(tile.id)! > 2 || tile.type !== 'normal' || i % 9 === 0)
    const details = links.filter((_, i) => i % 4 === 0).slice(0, 40).flatMap(([a, b], i) => {
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
      for (const side of [i % 2 ? -1 : 1, i % 2 ? 1 : -1]) {
        const point = { x: (a.x + b.x) / 2 - (b.y - a.y) / length * 1.65 * side,
          y: (a.y + b.y) / 2 + (b.x - a.x) / length * 1.65 * side }
        if (tiles.every(tile => Math.hypot(point.x - tile.x, point.y - tile.y) > 1.2) &&
          links.every(([u, v]) => segmentDistance(point, u, v) > .85)) return [{ ...point, kind: i % 5, turn: i * 41 % 55 - 27 }]
      }
      return []
    })
    return { route, rooms, details }
  }, [tiles, edges])
  return <g className="midnight-world" aria-hidden="true" pointerEvents="none">
    <defs>
      <pattern id={`${id}-floor`} width=".72" height=".72" patternUnits="userSpaceOnUse" patternTransform="rotate(12)">
        <rect width=".72" height=".72" fill="#292932" />
        <path d="M0 0H.72V.72M0 .36H.36V0M.36.36V.72" fill="none" stroke="#49404a" strokeWidth=".018" />
        <path d="M.13.13h.12M.47.55l.1.025" stroke="#8d7773" strokeWidth=".012" opacity=".4" />
      </pattern>
      <radialGradient id={`${id}-candle`}>
        <stop stopColor="#e5b46e" stopOpacity=".23" /><stop offset="1" stopColor="#e5b46e" stopOpacity="0" />
      </radialGradient>
    </defs>
    <path className="midnight-corridor-shadow" d={scene.route} />
    <path className="midnight-corridor-wall" d={scene.route} />
    <path className="midnight-corridor-floor" d={scene.route} stroke={`url(#${id}-floor)`} />
    <path className="midnight-corridor-carpet" d={scene.route} />
    {scene.rooms.map((tile, i) => <g key={tile.id} transform={`translate(${tile.x} ${tile.y}) rotate(${i % 2 * 90})`}>
      <rect x="-1.42" y="-1.2" width="2.84" height="2.4" fill={`url(#${id}-floor)`} stroke="#76626a" strokeWidth=".065" />
      <rect x="-1.31" y="-1.09" width="2.62" height="2.18" fill="none" stroke="#14131b" strokeWidth=".045" />
      <path d="M-1.4-.7h.45M.96.75h.45" fill="none" stroke="#b69975" strokeWidth=".035" />
      <path d="M.9-.83h.22v.25H.9Z" fill="#4c3b42" stroke="#96745e" strokeWidth=".025" />
    </g>)}
    {scene.details.map((point, i) => <g key={i} className="midnight-map-evidence" transform={`translate(${point.x} ${point.y}) rotate(${point.turn})`}>
      {point.kind === 0 ? <g transform="scale(.009)"><Bloodstain /></g> : point.kind === 1 ? <g>
        <circle r=".8" fill={`url(#${id}-candle)`} />
        <path d="M-.13.17h.26v.06h-.26ZM-.065.17v-.3h.13v.3Z" fill="#cfc09e" stroke="#6e5e58" strokeWidth=".025" />
        <path className="midnight-candle-flame" d="M0-.38q-.16.16 0 .23.14-.07 0-.23Z" fill="#edc46f" />
      </g> : point.kind === 2 ? <g stroke="#a99c8b" strokeWidth=".027" fill="none" strokeLinecap="round" opacity=".55">
        <ellipse cy="-.42" rx=".12" ry=".16" /><path d="M-.12-.26-.27-.11-.46-.34-.52-.27-.3.08-.13.1-.18.34-.31.64-.2.7.04.37.18.6.29.55.15.12.29-.03.49.07.53-.02.24-.24.12-.26" />
      </g> : point.kind === 3 ? <g transform="rotate(-10)">
        <rect x="-.35" y="-.42" width=".7" height=".84" fill="#bdb298" stroke="#16151b" strokeWidth=".035" />
        <g transform="scale(.007)" color="#64333e"><Fingerprint /></g>
        <path d="M-.19.29H.19" stroke="#6a5a55" strokeWidth=".03" />
      </g> : <g stroke="#675660" strokeWidth=".05" fill="none" opacity=".7">
        <path d="M-.3-.25.2.3M-.2-.3.3.25M-.36-.12.09.34" />
      </g>}
    </g>)}
    <g className="midnight-map-dust" fill="#d5c9ad" opacity=".2">
      {scene.details.map((point, i) => <circle key={i} cx={point.x + .6} cy={point.y - .7} r=".025" style={{ animationDelay: `${-i * 1.2}s` }} />)}
    </g>
    <path className="midnight-thread-shadow" d={scene.route} />
  </g>
}

function CategoryMark({ shape }: { shape: ChallengeShape }) {
  if (shape === 'circle') return <g transform="scale(.0053)" color="#5d3544"><Eye /></g>
  if (shape === 'star') return <g stroke="#5d3544" strokeWidth=".025" fill="none">
    <circle r=".22" /><path d="M0-.22.13.18-.21-.06H.21L-.13.18Z" />
  </g>
  if (shape === 'triangle') return <g stroke="#5d3544" strokeWidth=".022">
    <path d="M-.1.19V-.06h.2v.25ZM-.16.2h.32" fill="#b49c81" />
    <path d="M0-.29q-.15.17 0 .21.14-.07 0-.21Z" fill="#b83d4b" />
  </g>
  if (shape === 'square') return <g transform="rotate(35)" stroke="#5d3544" strokeWidth=".023">
    <path d="M-.055.04V-.28Q.17-.1.055.04Z" fill="#a49fa3" />
    <path d="M-.065.04h.13v.21h-.13Z" fill="#40343e" /><path d="M-.055-.22v.15" stroke="#b53348" strokeWidth=".045" />
  </g>
  return <g stroke="#5d3544" strokeWidth=".023"><path d="M0-.27.19.02 0 .24-.19.02Z" fill="#cbb2ca" /><path d="M0-.27V.24L-.09.015Z" fill="#886481" /></g>
}

export function EvidenceTokens({ tiles, categories }: Extract<ArtworkProps, { scene: 'tokens' }>) {
  const lookup = new Map(categories.map(category => [category.id, category]))
  return <g className="midnight-token-art" aria-hidden="true" pointerEvents="none">
    {tiles.map((tile, i) => {
      const category = lookup.get(tile.challenge_category ?? '')
      return <g key={tile.id} transform={`translate(${tile.x} ${tile.y})`}>
        {category ? <>
          <path d={categoryShapePaths[category.shape]} transform="scale(.76)" fill="#e4d7b9" stroke="#241d28" strokeWidth=".02" />
          <CategoryMark shape={category.shape} />
        </> : tile.type === 'start' ? <g stroke="#8a373f" strokeWidth=".025" fill="none">
          <rect x="-.36" y="-.35" width=".72" height=".7" /><path d="M-.3.28.3-.28M-.32-.15v-.14h.13m.38.43v.14h-.13" />
        </g> : tile.type === 'finish' ? <g stroke="#b38c5b" strokeWidth=".03" fill="none">
          <path d="M-.22.27V-.27h.44V.27ZM-.3.28h.6" /><circle cx=".12" cy=".02" r=".025" fill="#b38c5b" />
        </g> : !tile.challenge && !tile.curse && <>
          <g transform="translate(0 -.04) scale(.006)" color="#5b4b4d"><Fingerprint /></g>
          <text y=".35" textAnchor="middle" fill="#7b4d4d" fontFamily="monospace" fontSize=".1">{String(i + 1).padStart(2, '0')}</text>
        </>}
      </g>
    })}
  </g>
}
