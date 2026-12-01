import { useEffect, useRef, useState } from 'react'
import type { ReactNode, PointerEvent } from 'react'

type Point = { x: number; y: number }
type Camera = Point & { zoom: number }
type FocusArea = Point & { width?: number; height?: number }

export default function BoardViewport({ children, home, focus, onHome, onInteraction, overlay }: {
  children: ReactNode; home: Point; focus: FocusArea & { id: string | null }
  onHome: () => void; onInteraction: () => void; overlay?: ReactNode
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const dragged = useRef(false)
  const origin = useRef<Point>({ x: 0, y: 0 })
  const pressedAt = useRef(0)
  const lastTap = useRef<(Point & { time: number }) | null>(null)
  const suppressClick = useRef(false)
  const animation = useRef<number | null>(null)
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, zoom: 1 })
  const cameraRef = useRef(camera)
  const focusRef = useRef<FocusArea>(focus)
  const { x: focusX, y: focusY, id: focusId, width: focusWidth, height: focusHeight } = focus

  function updateCamera(next: Camera) {
    cameraRef.current = next
    setCamera(next)
  }

  function stopAnimation() {
    if (animation.current !== null) cancelAnimationFrame(animation.current)
    animation.current = null
  }

  function center(point: FocusArea, resetZoom = false, animate = true) {
    const rect = viewport.current?.getBoundingClientRect()
    if (!rect) return
    stopAnimation()
    const from = cameraRef.current
    // Leave room for the legend and view controls when framing possible moves.
    const zoom = Math.min(resetZoom ? 1 : from.zoom,
      point.width ? Math.max(1, rect.width - 40) / point.width : Infinity,
      point.height ? Math.max(1, rect.height - 128) / point.height : Infinity)
    const target = { x: rect.width / 2 - point.x * zoom,
      y: rect.height * (point.height ? 0.5 : 0.45) - point.y * zoom, zoom }
    if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      updateCamera(target)
      return
    }
    const started = performance.now()
    function frame(now: number) {
      const progress = Math.min(1, (now - started) / 650)
      const eased = 1 - (1 - progress) ** 3
      updateCamera({ x: from.x + (target.x - from.x) * eased,
        y: from.y + (target.y - from.y) * eased, zoom: from.zoom + (zoom - from.zoom) * eased })
      animation.current = progress < 1 ? requestAnimationFrame(frame) : null
    }
    animation.current = requestAnimationFrame(frame)
  }

  function goHome() {
    onHome()
    focusRef.current = home
    center(home, true)
  }

  useEffect(() => {
    const point = { x: focusX, y: focusY, width: focusWidth, height: focusHeight }
    focusRef.current = point
    if (!pointers.current.size) center(point)
  }, [focusX, focusY, focusId, focusWidth, focusHeight])

  useEffect(() => {
    const element = viewport.current!
    center(focusRef.current, false, false)
    const observer = new ResizeObserver(() => {
      if (!pointers.current.size) center(focusRef.current)
    })
    observer.observe(element)
    return () => { observer.disconnect(); stopAnimation() }
  }, [])

  function zoom(factor: number, point?: Point) {
    const rect = viewport.current!.getBoundingClientRect()
    const anchor = point ?? { x: rect.width / 2, y: rect.height / 2 }
    stopAnimation()
    const current = cameraRef.current
    const next = Math.max(Math.min(0.5, current.zoom), Math.min(2.5, current.zoom * factor))
    const ratio = next / current.zoom
    updateCamera({ x: anchor.x - (anchor.x - current.x) * ratio,
      y: anchor.y - (anchor.y - current.y) * ratio, zoom: next })
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId)
    if (!previous) return
    const next = { x: event.clientX, y: event.clientY }
    const others = [...pointers.current.entries()].filter(([id]) => id !== event.pointerId)
    if (others.length) {
      dragged.current = true
      const other = others[0][1]
      const before = Math.hypot(previous.x - other.x, previous.y - other.y)
      const after = Math.hypot(next.x - other.x, next.y - other.y)
      const rect = viewport.current!.getBoundingClientRect()
      const a = { x: (previous.x + other.x) / 2 - rect.left, y: (previous.y + other.y) / 2 - rect.top }
      const b = { x: (next.x + other.x) / 2 - rect.left, y: (next.y + other.y) / 2 - rect.top }
      const current = cameraRef.current
      const nextZoom = Math.max(Math.min(0.5, current.zoom), Math.min(2.5, current.zoom * after / Math.max(1, before)))
      const ratio = nextZoom / current.zoom
      updateCamera({ x: b.x - (a.x - current.x) * ratio, y: b.y - (a.y - current.y) * ratio, zoom: nextZoom })
    } else {
      if (Math.hypot(next.x - origin.current.x, next.y - origin.current.y) > 6) dragged.current = true
      if (dragged.current) {
        event.currentTarget.setPointerCapture(event.pointerId)
        const current = cameraRef.current
        updateCamera({ ...current, x: current.x + next.x - previous.x, y: current.y + next.y - previous.y })
      }
    }
    pointers.current.set(event.pointerId, next)
  }

  function release(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    if (!pointers.current.has(event.pointerId)) return
    const now = performance.now()
    const tap = !cancelled && !dragged.current && pointers.current.size === 1 && now - pressedAt.current < 300
    pointers.current.delete(event.pointerId)
    if (!tap) { lastTap.current = null; return }
    const previous = lastTap.current
    if (previous && now - previous.time < 300 && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 28) {
      lastTap.current = null
      suppressClick.current = true
      goHome()
    } else {
      lastTap.current = { x: event.clientX, y: event.clientY, time: now }
    }
  }

  return <div className="board-area">
    <div ref={viewport} className="board-viewport" aria-label="Game board. Drag to pan, pinch to zoom. Double tap to find your piece."
      onPointerDown={(event) => {
        if (event.button !== 0) return
        onInteraction()
        stopAnimation()
        if (!pointers.current.size) {
          dragged.current = false
          suppressClick.current = false
          origin.current = { x: event.clientX, y: event.clientY }
          pressedAt.current = performance.now()
        } else {
          dragged.current = true
          lastTap.current = null
        }
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
      }}
      onPointerMove={move}
      onPointerUp={(event) => release(event)}
      onPointerCancel={(event) => release(event, true)}
      onLostPointerCapture={(event) => {
        // Starting a touch drag transfers capture from the SVG child to this viewport.
        if (event.target === event.currentTarget) release(event, true)
      }}
      onPointerLeave={(event) => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) release(event, true) }}
      onClickCapture={(event) => {
        if (event.detail !== 0 && (dragged.current || suppressClick.current)) {
          event.preventDefault()
          event.stopPropagation()
          suppressClick.current = false
        }
      }}
      onWheel={(event) => {
        onInteraction()
        lastTap.current = null
        const rect = viewport.current!.getBoundingClientRect()
        zoom(Math.exp(-event.deltaY * 0.002), { x: event.clientX - rect.left, y: event.clientY - rect.top })
      }}>
      <div className="board-camera" style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})` }}>
        {children}
      </div>
    </div>
    {overlay}
    <div className="board-tools" aria-label="Board view controls">
      <button className="secondary" aria-label="Zoom out" onClick={() => { onInteraction(); zoom(1 / 1.25) }}>−</button>
      <button className="secondary" aria-label="Zoom in" onClick={() => { onInteraction(); zoom(1.25) }}>+</button>
      <button className="secondary" title="Double tap the board to find your piece" onClick={goHome}>My piece</button>
    </div>
  </div>
}
