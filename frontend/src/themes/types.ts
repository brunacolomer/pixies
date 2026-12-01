import type { ChallengeCategory, Tile } from '../socket'

type MapArtwork = {
  tiles: readonly Tile[]
  edges: readonly { source: string; target: string }[]
  categories: readonly ChallengeCategory[]
}

// Artwork receives public drawing coordinates, with no actions or game-state setters.
export type ArtworkProps = { scene: 'lobby' } | { scene: 'challenge' } |
  ({ scene: 'board' } & MapArtwork) | ({ scene: 'tokens' } & MapArtwork)
