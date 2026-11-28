import { useEffect, useRef, useState } from 'react'
import { socket } from './socket'
import type { PlayerSession, Room, RoomResponse } from './socket'
import { invitedRoom } from './invitations'

type RoomEvent = 'create_room' | 'join_room' | 'leave_room' | 'start_game' | 'roll_dice' | 'move_piece'
  | 'skip_absent_turn' | 'remove_absent'
type Status = 'connecting' | 'recovering' | 'ready' | 'sending' | 'conflict' | 'replaced'
const storageKey = 'pixies.session'

function storedSession(key: string): PlayerSession | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null')
    return value && typeof value.code === 'string' && typeof value.player_id === 'string'
      && typeof value.recovery_key === 'string' ? value : null
  } catch {
    return null
  }
}

function readSession(): PlayerSession | null {
  const active = storedSession(storageKey)
  return invitedRoom ? storedSession(`${storageKey}.${invitedRoom}`)
    ?? (active?.code === invitedRoom ? active : null) : active
}

export function useRoom() {
  const [room, setRoom] = useState<Room | null>(null)
  const [session, setSession] = useState(readSession)
  const [status, setStatus] = useState<Status>('connecting')
  const [error, setError] = useState('')
  const saved = useRef(session)
  const phase = useRef<Status>('connecting')
  const takeover = useRef(false)
  const epoch = useRef(0)
  const recover = useRef<(takeover?: boolean) => Promise<void>>(async () => {})

  function changeStatus(value: Status) {
    phase.current = value
    setStatus(value)
  }

  function paused() {
    return phase.current === 'conflict' || phase.current === 'replaced'
  }

  function remember(value: PlayerSession | null) {
    const previous = saved.current
    saved.current = value
    setSession(value)
    try {
      if (value) {
        const active = storedSession(storageKey)
        if (active) localStorage.setItem(`${storageKey}.${active.code}`, JSON.stringify(active))
        localStorage.setItem(`${storageKey}.${value.code}`, JSON.stringify(value))
        localStorage.setItem(storageKey, JSON.stringify(value))
      } else if (previous) {
        for (const key of [storageKey, `${storageKey}.${previous.code}`]) {
          if (storedSession(key)?.recovery_key === previous.recovery_key) localStorage.removeItem(key)
        }
      }
    } catch {
      setError('Browser storage is unavailable. Keep this page open to retain your player.')
    }
  }

  function updateRoom(value: Room) {
    // Ignore acknowledgements older than the latest broadcast.
    setRoom(current => current?.code === value.code && current.revision > value.revision ? current : value)
  }

  function rejected(response: Extract<RoomResponse, { ok: false }>) {
    setError(response.error)
    if (response.code === 'session_in_use' || (response.code === 'session_inactive' && saved.current)) {
      changeStatus('conflict')
    } else if (response.code === 'invalid_session' || response.code === 'room_not_found'
      || response.code === 'session_inactive') {
      remember(null)
      setRoom(null)
      changeStatus('ready')
    }
  }

  useEffect(() => {
    function invalidate() { ++epoch.current }

    async function synchronize(force = false) {
      const version = ++epoch.current
      changeStatus('recovering')
      try {
        const credentials = saved.current
        const response: RoomResponse = await socket.volatile.timeout(5000).emitWithAck(
          credentials ? 'resume_room' : 'sync_room',
          credentials ? { code: credentials.code, recovery_key: credentials.recovery_key, takeover: force } : {},
        )
        if (version !== epoch.current) return
        changeStatus('ready')
        if (response.ok) {
          if (response.session) remember(response.session)
          if (response.room) updateRoom(response.room)
          setError('')
        } else rejected(response)
      } catch {
        if (version !== epoch.current) return
        socket.disconnect()
        socket.connect()
      }
    }
    recover.current = synchronize

    function onConnect() {
      if (paused()) return
      if (saved.current) {
        const force = takeover.current
        takeover.current = false
        void synchronize(force)
      } else {
        changeStatus('ready')
        setError('')
      }
    }
    function onDisconnect(reason: string) {
      if (reason === 'io server disconnect' && saved.current && !paused()) {
        onReplaced()
        return
      }
      invalidate()
      if (!paused()) changeStatus('connecting')
    }
    function onConnectError() {
      if (!paused()) setError('Cannot connect to the server. Retrying…')
    }
    function onRoom(value: Room) {
      if (!paused() && value.code === saved.current?.code) updateRoom(value)
    }
    function onReplaced() {
      invalidate()
      changeStatus('replaced')
      setError('Control of this player was moved to another window.')
      socket.disconnect()
    }

    socket.on('connect', onConnect)
    socket.on('disconnect', onDisconnect)
    socket.on('connect_error', onConnectError)
    socket.on('room_updated', onRoom)
    socket.on('game_started', onRoom)
    socket.on('session_ready', remember)
    socket.on('session_replaced', onReplaced)
    socket.connect()

    return () => {
      invalidate()
      socket.off('connect', onConnect)
      socket.off('disconnect', onDisconnect)
      socket.off('connect_error', onConnectError)
      socket.off('room_updated', onRoom)
      socket.off('game_started', onRoom)
      socket.off('session_ready', remember)
      socket.off('session_replaced', onReplaced)
      socket.disconnect()
    }
  }, [])

  async function send(event: RoomEvent, payload = {}) {
    if (!socket.connected || phase.current !== 'ready') return
    const version = epoch.current
    changeStatus('sending')
    setError('')
    try {
      const response: RoomResponse = await socket.volatile.timeout(5000).emitWithAck(event, payload)
      if (version !== epoch.current) return
      if (!response.ok) rejected(response)
      else if (event === 'leave_room') {
        remember(null)
        setRoom(null)
      } else {
        if (response.session) remember(response.session)
        if (response.room) updateRoom(response.room)
      }
      return response
    } catch {
      if (version === epoch.current && socket.connected) {
        setError('Confirmation lost. Recovering the current state…')
        await recover.current()
      }
    } finally {
      if (version === epoch.current && !paused()) changeStatus('ready')
    }
  }

  function continueHere() {
    setError('')
    changeStatus('recovering')
    if (socket.connected) void recover.current(true)
    else {
      takeover.current = true
      socket.connect()
    }
  }

  const connected = status === 'ready' || status === 'sending'
  return {
    room, connected, pending: status === 'sending', error, send,
    playerId: session?.player_id, continueHere,
    needsTakeover: status === 'conflict' || status === 'replaced',
    sessionCode: session?.code,
    connectionMessage: connected ? 'Connected'
      : status === 'recovering' ? 'Recovering player…'
      : status === 'conflict' || status === 'replaced' ? 'Player active in another window'
      : session ? 'Reconnecting…' : 'Connecting…',
  }
}
