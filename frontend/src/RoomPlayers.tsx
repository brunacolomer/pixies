import type { Room } from './socket'

interface RoomPlayersProps {
  room: Room
  playerId: string | undefined
  disabled: boolean
  onSkip: (playerId: string) => void
  onRemove: (playerId: string) => void
}

export default function RoomPlayers({ room, playerId, disabled, onSkip, onRemove }: RoomPlayersProps) {
  const isHost = room.host_id === playerId
  const game = room.game_state
  return <ul className="players">
    {Object.entries(room.players).map(([id, name]) => {
      const absent = !room.connected_players.includes(id)
      const current = game?.current_player === id
      return <li key={id}>
        <div className="player-details">
          <span>{name}{id === playerId ? ' (you)' : ''}</span>
          <div className="player-badges">
            {id === room.host_id && <span className="badge">Host</span>}
            {current && <span className="badge">Current turn</span>}
            {absent && <span className="absent">Disconnected</span>}
          </div>
        </div>
        {isHost && absent && <div className="player-actions">
          {current && !game?.winner && <button className="secondary" disabled={disabled}
            aria-label={`Skip turn for ${name}`} onClick={() => onSkip(id)}>Skip turn</button>}
          <button className="secondary" disabled={disabled} aria-label={`Remove ${name}`}
            onClick={() => onRemove(id)}>Remove</button>
        </div>}
      </li>
    })}
  </ul>
}
