import { useEffect, useState } from 'react'
import { useRoom } from './useRoom'
import Game from './Game'
import RoomInvitation from './RoomInvitation'
import RoomPlayers from './RoomPlayers'
import { invitedRoom } from './invitations'
import { applyTheme, savedTheme } from './themes'
import type { ThemeName } from './themes'
import ThemePicker from './ThemePicker'
import ThemeArtwork from './ThemeArtwork'
import { gamePresets } from './gamePresets'
import type { GamePresetName } from './gamePresets'

function App() {
  const [nickname, setNickname] = useState('')
  const [code, setCode] = useState(invitedRoom)
  const [selectedTheme, setSelectedTheme] = useState<ThemeName>(savedTheme)
  const [selectedGame, setSelectedGame] = useState<GamePresetName>('party')
  const preset = gamePresets[selectedGame]
  const { room, connected, pending, error, send, playerId, needsTakeover,
    continueHere, sessionCode, connectionMessage } = useRoom()
  const disabled = !connected || pending
  const isHost = room?.host_id === playerId

  useEffect(() => { applyTheme(selectedTheme) }, [selectedTheme])

  if (needsTakeover) {
    return <main className="lobby">
      <h1>Pixies</h1>
      <h2>Room <code>{sessionCode}</code></h2>
      <p role="alert">{error}</p>
      <button onClick={continueHere}>Continuar aquí</button>
    </main>
  }

  if (room?.game_state) {
    return <Game room={room} playerId={playerId}
      connected={connected} pending={pending} error={error}
      connectionMessage={connectionMessage} send={send}
      theme={selectedTheme} onThemeChange={setSelectedTheme} />
  }

  return (
    <main className={`lobby ${room ? 'in-room' : 'at-entry'}`}>
      <ThemeArtwork theme={selectedTheme} scene="lobby" />
      <div className="lobby-content">
      <header>
        <h1>Pixies</h1>
        <p role="status">{connectionMessage}</p>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      <ThemePicker value={selectedTheme} onChange={setSelectedTheme} />
      {room ? (
        <section aria-labelledby="room-title">
          <h2 id="room-title">Room <code>{room.code}</code></h2>
          <RoomInvitation code={room.code} />
          <RoomPlayers room={room} playerId={playerId} disabled={disabled} send={send} />
          {isHost ? (
            <>
              <div className="theme-selector">
                <label htmlFor="game-preset">Joc</label>
                <select id="game-preset" value={selectedGame} disabled={disabled} aria-describedby="game-description"
                  onChange={event => setSelectedGame(event.target.value as GamePresetName)}>
                  {Object.entries(gamePresets).map(([id, game]) => <option key={id} value={id}>{game.name}</option>)}
                </select>
              </div>
              <p id="game-description">{preset.description}</p>
              <button disabled={disabled}
                onClick={() => send('start_game', { definition: preset.definition })}>Start game</button>
            </>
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
      </div>
    </main>
  )
}

export default App
