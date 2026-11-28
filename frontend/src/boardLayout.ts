import type { Board } from './socket'

// Coordinates come from the server. Only orient squares along their local path.
export function layoutBoard(board: Board) {
  const display = new Map(board.tiles.map(tile => [tile.id, { ...tile, rotation: 0 }]))
  const neighbors = new Map(board.tiles.map(tile => [tile.id, [] as string[]]))
  for (const edge of board.edges) {
    neighbors.get(edge.source)!.push(edge.target)
    neighbors.get(edge.target)!.push(edge.source)
  }
  for (const [id, tile] of display) {
    const links = neighbors.get(id)!
    if (links.length !== 2 || tile.type !== 'normal') continue
    const a = display.get(links[0])!
    const b = display.get(links[1])!
    const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI
    tile.rotation = ((angle + 225) % 90) - 45
  }
  return display
}
