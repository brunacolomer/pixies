import { useEffect, useRef, useState } from 'react'
import type { GameEvent } from './socket'

interface Notice {
  id: string
  kind: GameEvent['kind']
  label: string
  title: string
  detail: string
}

function describe(event: GameEvent, players: Record<string, string>): Notice {
  const actor = players[event.player_id]
  const names = event.captured_ids.map(id => players[id])
  const victims = names.length <= 2 ? names.join(' i ') : `${names.slice(0, 2).join(', ')} i ${names.length - 2} més`
  const captureDetail = names.length ? `${victims} ${names.length === 1 ? 'torna' : 'tornen'} a la sortida.` : ''
  const curseDetail = event.curse_to ? `${players[event.curse_to]} rep la maledicció.` : ''
  if (event.kind === 'victory') return { id: event.id, kind: event.kind, label: 'VICTÒRIA!',
    title: `${actor} guanya la partida!`, detail: captureDetail || 'Ha arribat a la meta amb una tirada exacta.' }
  if (event.kind === 'capture') return { id: event.id, kind: event.kind, label: names.length > 1 ? 'CAPTURA MÚLTIPLE!' : 'CAPTURA!',
    title: `${actor} captura ${names.length === 1 ? names[0] : `${names.length} rivals`}`,
    detail: [captureDetail, curseDetail].filter(Boolean).join(' ') }
  return { id: event.id, kind: event.kind, label: 'MALEDICCIÓ!',
    title: event.curse_from ? `${actor} passa la maledicció a ${players[event.curse_to!]}` : `${actor} rep la maledicció`,
    detail: event.curse_from ? curseDetail : 'Passa-la capturant un rival!' }
}

export default function GameNotice({ event, players }: { event: GameEvent | null; players: Record<string, string> }) {
  // A recovered snapshot is context, not a fresh event to replay.
  const seen = useRef(event?.id)
  const [queue, setQueue] = useState<Notice[]>([])
  const notice = queue[0]
  useEffect(() => {
    if (!event || event.id === seen.current) return
    seen.current = event.id
    const next = describe(event, players)
    setQueue(current => next.kind === 'victory' ? [next] : [...current, next])
  }, [event, players])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setQueue(current => current.slice(1)), 5200)
    return () => clearTimeout(timer)
  }, [notice])

  return <div className="game-announcements" role="status" aria-live="polite" aria-atomic="true">
    {notice && <article key={notice.id} className={`game-notice notice-${notice.kind}`} data-event-id={notice.id}>
      <span className="notice-icon" aria-hidden="true">{notice.kind === 'victory' ? '★' : notice.kind === 'curse' ? '☠' : '⚡'}</span>
      <div className="notice-copy">
        <span className="notice-label">{notice.label}</span>
        <h2>{notice.title}</h2>
        <p>{notice.detail}</p>
      </div>
      <button className="notice-close" aria-label="Tanca l’avís" onClick={() => setQueue(current => current.slice(1))}>×</button>
      <span className="notice-progress" aria-hidden="true" />
    </article>}
  </div>
}
