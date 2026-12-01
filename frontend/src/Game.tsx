import { useEffect, useRef, useState } from 'react'
import type { Room } from './socket'
import type { useRoom } from './useRoom'
import Board from './Board'
import Dice from './Dice'
import RoomInvitation from './RoomInvitation'
import RoomPlayers from './RoomPlayers'
import ChallengeCard from './ChallengeCard'
import GameNotice from './GameNotice'
import ThemePicker from './ThemePicker'
import type { ThemeName } from './themes'

interface GameProps {
  room: Room
  playerId: string | undefined
  connected: boolean
  connectionMessage: string
  pending: boolean
  error: string
  send: ReturnType<typeof useRoom>['send']
  theme: ThemeName
  onThemeChange: (theme: ThemeName) => void
}

export default function Game({ room, playerId, connected, connectionMessage, pending, error, send, theme, onThemeChange }: GameProps) {
  const game = room.game_state!
  const challenge = game.pending_challenge
  const curse = game.active_curse
  const category = game.definition.challenge_categories?.find(item => item.id === challenge?.category)
  const [menuOpen, setMenuOpen] = useState(false)
  const [rolling, setRolling] = useState(false)
  const [lastDie, setLastDie] = useState<number | null>(game.die)
  const menu = useRef<HTMLDialogElement>(null)
  const myTurn = game.current_player === playerId && !game.winner
  useEffect(() => {
    if (menuOpen) menu.current?.showModal()
    else menu.current?.close()
  }, [menuOpen])

  async function roll() {
    if (rolling || !connected || pending || !myTurn || game.die !== null || challenge) return
    setRolling(true)
    const started = performance.now()
    try {
      const response = await send('roll_dice')
      // A short shake, with no client-generated random faces.
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, 450 - (performance.now() - started))))
      if (response?.ok) {
        const state = response.room?.game_state
        // Skipped turns clear `die`; the existing server message retains it.
        const skippedRoll = state?.message.match(/ rolled ([1-6])\. No valid moves\. Turn skipped\./)
        setLastDie(state?.die ?? (skippedRoll ? Number(skippedRoll[1]) : null))
      }
    } finally {
      setRolling(false)
    }
  }
  const status = !connected ? connectionMessage : game.winner ? `${game.players[game.winner]} wins!`
    : rolling ? 'Rolling…' : myTurn ? game.die !== null ? 'Tap a highlighted tile' : 'Tap the die to roll'
    : `Waiting for ${game.players[game.current_player ?? ''] ?? 'players'}`

  return <main className="game-screen">
    <div className="game-top">
    <header className="game-header">
      <strong role="status">{game.winner ? 'Game over' : myTurn ? 'Your turn' : `${game.players[game.current_player ?? '']}’s turn`}</strong>
      <code>{room.code}</code>
      <button className="secondary icon-button" aria-label="Open game menu" aria-haspopup="dialog"
        onClick={() => setMenuOpen(true)}>☰</button>
    </header>
      {curse && <aside className={`curse-status${curse.player_id === playerId ? ' own-curse' : ''}`}
        aria-label="Maledicció activa" role="status" data-curse-holder={curse.player_id}>
        <span className="curse-status-symbol" aria-hidden="true">☠</span>
        <div>
          <strong>Maledicció: {game.players[curse.player_id]}{curse.player_id === playerId ? ' (tu)' : ''}</strong>
          <p className="curse-text">{curse.text}</p>
          <small>Passa-la capturant un rival.</small>
        </div>
      </aside>}
    </div>
    <Board game={game} playerId={playerId} theme={theme}
      disabled={!connected || pending || rolling || menuOpen || !!challenge}
      onMove={tileId => { void send('move_piece', { tile_id: tileId }) }} />
    <GameNotice event={game.last_event} players={game.players} />
    {challenge && <ChallengeCard key={challenge.id} challenge={challenge} category={category}
      playerName={game.players[challenge.player_id]} myTurn={myTurn} connected={connected} pending={pending}
      menuOpen={menuOpen} connectionMessage={connectionMessage} error={error} theme={theme}
      onResolve={outcome => { void send('resolve_challenge', { challenge_id: challenge.id, outcome }) }} />}
    <footer className="game-controls">
      <Dice value={rolling ? lastDie : game.die ?? lastDie} rolling={rolling}
        disabled={!connected || pending || !myTurn || !!challenge || game.die !== null || !!game.winner} onRoll={() => { void roll() }} />
      <div className="game-feedback">
        <strong role="status">{challenge ? 'Carta sorpresa en joc' : status}</strong>
        {!challenge && (error ? <p className="error" role="alert">{error}</p> : game.message && <p>{game.message}</p>)}
      </div>
    </footer>
    <dialog ref={menu} className="game-menu" onCancel={() => setMenuOpen(false)} onClose={() => setMenuOpen(false)}>
      <div className="menu-heading"><h2>Room {room.code}</h2>
        <button className="secondary icon-button" aria-label="Close menu" onClick={() => setMenuOpen(false)}>×</button></div>
      <p role="status">{connectionMessage}</p>
      <ThemePicker value={theme} onChange={onThemeChange} />
      {game.definition.curse && <p>☠ La maledicció es rep en una casella i es passa capturant un rival. No canvia el dau, el moviment ni qui guanya.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <RoomInvitation code={room.code} />
      <RoomPlayers room={room} playerId={playerId} disabled={!connected || pending} send={send} />
      <button className="secondary" disabled={!connected || pending} onClick={() => send('leave_room')}>Leave game</button>
    </dialog>
  </main>
}
