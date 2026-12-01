import type { Room } from './socket'
import type { useRoom } from './useRoom'

interface RoomPlayersProps {
  room: Room
  playerId: string | undefined
  disabled: boolean
  send: ReturnType<typeof useRoom>['send']
}

export default function RoomPlayers({ room, playerId, disabled, send }: RoomPlayersProps) {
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
            {game?.skipped_turns?.includes(id) && <span className="badge">Perd el pròxim torn</span>}
            {game?.active_curse?.player_id === id && <span className="badge">☠ Maledicció</span>}
            {absent && <span className="absent">Disconnected</span>}
          </div>
        </div>
        {isHost && absent && <div className="player-actions">
          {current && !game?.winner && <button className="secondary" disabled={disabled}
            aria-label={`Skip turn for ${name}`}
            onClick={() => send('skip_absent_turn', { player_id: id })}>Skip turn</button>}
          <button className="secondary" disabled={disabled} aria-label={`Remove ${name}`}
            onClick={() => send('remove_absent', { player_id: id })}>Remove</button>
        </div>}
      </li>
    })}
  </ul>
}
