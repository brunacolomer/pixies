import { io } from 'socket.io-client'

export interface Tile {
  id: string
  x: number
  y: number
  type: 'start' | 'normal' | 'finish'
}

export interface Board {
  tiles: Tile[]
  edges: { source: string; target: string }[]
  starts: Record<string, string>
}

export interface GameState {
  definition: {
    length: number
    encounter_frequency: number
    allow_backward: boolean
  }
  board: Board
  players: Record<string, string>
  positions: Record<string, string>
  current_player: string | null
  die: number | null
  valid_moves: string[]
  winner: string | null
  message: string
}

export interface Room {
  code: string
  revision: number
  host_id: string | null
  players: Record<string, string>
  connected_players: string[]
  game_state: GameState | null
}

export interface PlayerSession {
  code: string
  player_id: string
  recovery_key: string
}

export type RoomResponse =
  | { ok: true; room?: Room; session?: PlayerSession }
  | { ok: false; error: string; code?: string }

export const socket = io(import.meta.env.VITE_BACKEND_URL || 'http://localhost:8000', {
  autoConnect: false,
})
