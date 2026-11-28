import { useState } from 'react'
import { useRoom } from './useRoom'
import Game from './Game'
import RoomInvitation from './RoomInvitation'
import RoomPlayers from './RoomPlayers'
import { invitedRoom } from './invitations'
import './App.css'

function App() {
  const [nickname, setNickname] = useState('')
  const [code, setCode] = useState(invitedRoom)
  const { room, connected, pending, error, send, playerId, needsTakeover,
    continueHere, sessionCode, connectionMessage } = useRoom()
  const disabled = !connected || pending
  const isHost = room?.host_id === playerId

  if (needsTakeover) {
    return <main className="lobby">
      <h1>Pixies</h1>
      <h2>Room <code>{sessionCode}</code></h2>
      <p role="alert">{error}</p>
      <p>Continue here to move control to this window. The other window will stop controlling this player.</p>
      <button onClick={continueHere}>Continuar aquí</button>
    </main>
  }

  if (room?.game_state) {
    return <Game room={room} game={room.game_state} playerId={playerId}
      connected={connected} pending={pending} error={error}
      connectionMessage={connectionMessage}
      onLeave={() => { void send('leave_room') }}
      onSkip={id => { void send('skip_absent_turn', { player_id: id }) }}
      onRemove={id => { void send('remove_absent', { player_id: id }) }}
      onRoll={() => send('roll_dice')}
      onMove={(tileId) => { void send('move_piece', { tile_id: tileId }) }} />
  }

  return (
    <main className="lobby">
      <header>
        <h1>Pixies</h1>
        <p role="status">{connectionMessage}</p>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {room ? (
        <section aria-labelledby="room-title">
          <h2 id="room-title">Room <code>{room.code}</code></h2>
          <p>Share this code with your friends.</p>
          <RoomInvitation code={room.code} />
          <RoomPlayers room={room} playerId={playerId} disabled={disabled}
            onSkip={id => { void send('skip_absent_turn', { player_id: id }) }}
            onRemove={id => { void send('remove_absent', { player_id: id }) }} />
          {room.started ? (
            <p role="status">Game started!</p>
          ) : isHost ? (
            <button disabled={disabled} onClick={() => send('start_game')}>Start game</button>
          ) : (
            <p role="status">Waiting for the host to start the game…</p>
          )}
          <button className="secondary" disabled={disabled} onClick={() => send('leave_room')}>
            Leave room
          </button>
        </section>
      ) : (
        <form onSubmit={(event) => {
          event.preventDefault()
          void send('join_room', { nickname: nickname.trim(), code: code.trim() })
        }}>
          {invitedRoom && <p>Invitation to room <code>{code}</code>. Enter your nickname to join.</p>}
          <label htmlFor="nickname">Nickname</label>
          <input id="nickname" value={nickname} onChange={(event) => setNickname(event.target.value)}
            maxLength={30} required autoComplete="nickname" />
          {!invitedRoom && <>
            <button type="button" disabled={disabled || !nickname.trim()}
              onClick={() => send('create_room', { nickname: nickname.trim() })}>
              Create room
            </button>
            <div className="divider">or join a room</div>
          </>}
          <label htmlFor="code">Room code</label>
          <input id="code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())}
            maxLength={6} required autoComplete="off" spellCheck={false} />
          <button type="submit" disabled={disabled || !nickname.trim() || !code.trim()}>Join room</button>
          {invitedRoom && <a href="/">Create a different room</a>}
        </form>
      )}
    </main>
  )
}

export default App
