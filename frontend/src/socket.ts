import { io } from 'socket.io-client'

export type ChallengeShape = 'square' | 'circle' | 'star' | 'diamond' | 'triangle'
export type SkipPenalty = { type: 'skip_turn' } | { type: 'move_back'; steps: number }

export interface ChallengeCategory {
  id: string
  name: string
  description: string
  color: string
  shape: ChallengeShape
}

export interface Tile {
  id: string
  x: number
  y: number
  type: 'start' | 'normal' | 'finish'
  challenge?: boolean
  challenge_category?: string
  curse?: boolean
}

export interface Board {
  tiles: Tile[]
  edges: { source: string; target: string }[]
  starts: Record<string, string>
}

export interface GameEvent {
  id: string
  kind: 'capture' | 'victory' | 'curse'
  player_id: string
  captured_ids: string[]
  curse_from: string | null
  curse_to: string | null
}

export interface GameState {
  definition: {
    length: number
    encounter_frequency: number
    allow_backward: boolean
    challenges: (string | { text: string; category?: string; skip_penalty?: SkipPenalty | null })[]
    challenge_categories: ChallengeCategory[]
    curse: { text: string; tiles: number } | null
  }
  board: Board
  players: Record<string, string>
  positions: Record<string, string>
  current_player: string | null
  die: number | null
  valid_moves: string[]
  pending_challenge: { id: string; player_id: string; tile_id: string; text: string; category?: string; skip_penalty?: SkipPenalty } | null
  skipped_turns: string[]
  active_curse: { player_id: string; text: string } | null
  last_event: GameEvent | null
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

const backendUrl = new URL(window.location.origin)
backendUrl.port = '8000'

export const socket = io(import.meta.env.VITE_BACKEND_URL || backendUrl.origin, {
  autoConnect: false,
})
