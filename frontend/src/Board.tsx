import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react'
import type { GameState } from './socket'
import { layoutBoard } from './boardLayout'
import BoardViewport from './BoardViewport'
import ChallengeCategories from './ChallengeCategories'
import { categoryShapePaths } from './challengeShapes'
import ThemeArtwork from './ThemeArtwork'
import { themes } from './themes'
import type { ThemeName } from './themes'

interface BoardProps {
  game: GameState
  playerId: string | undefined
  disabled: boolean
  onMove: (tileId: string) => void
  theme: ThemeName
}

export default function Board({ game, playerId, disabled, onMove, theme }: BoardProps) {
  const { board } = game
  const categories = game.definition.challenge_categories ?? []
  const categoryById = new Map(categories.map(category => [category.id, category]))
  const [followedPlayer, setFollowedPlayer] = useState(game.winner ?? game.current_player)
  const previousTurn = useRef({ player: game.current_player, positions: game.positions })
  const followTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const moveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  function inspect() {
    clearTimeout(followTimer.current)
    clearTimeout(moveTimer.current)
  }

  useEffect(() => () => inspect(), [])
  useEffect(() => { clearTimeout(moveTimer.current) }, [disabled, game.current_player, game.die])
  useEffect(() => {
    const previous = previousTurn.current
    const next = game.winner ?? game.current_player
    previousTurn.current = { player: next, positions: game.positions }
    if (previous.player && game.positions[previous.player] &&
      previous.positions[previous.player] !== game.positions[previous.player]) {
      clearTimeout(followTimer.current)
      setFollowedPlayer(previous.player)
      // Show the landing before following the next turn, including captures.
      followTimer.current = setTimeout(() => setFollowedPlayer(next), 1000)
    } else if (previous.player !== next || game.die !== null) {
      clearTimeout(followTimer.current)
      setFollowedPlayer(next)
    }
  }, [game.current_player, game.positions, game.winner, game.die])

  function selectTile(event: MouseEvent<SVGElement>, tileId: string) {
    clearTimeout(moveTimer.current)
    if (event.detail === 0) onMove(tileId)
    // Leave time for a second tap to recenter without submitting a move.
    else moveTimer.current = setTimeout(() => onMove(tileId), 320)
  }
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 640px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 640px)')
    const update = () => setMobile(media.matches)
    media.addEventListener('change', update)
    update()
    return () => media.removeEventListener('change', update)
  }, [])
  const tiles = useMemo(() => {
    const layout = layoutBoard(board)
    if (mobile) {
      for (const tile of layout.values()) {
        [tile.x, tile.y] = [tile.y, tile.x]
        tile.rotation = -tile.rotation
      }
    }
    return layout
  }, [board, mobile])
  const displayTiles = useMemo(() => [...tiles.values()], [tiles])
  const starts = new Map(Object.entries(board.starts).map(([id, tileId]) => [tileId, id]))
  const xs = [...tiles.values()].map((tile) => tile.x)
  const ys = [...tiles.values()].map((tile) => tile.y)
  const padding = 1.2
  const minX = Math.min(...xs) - padding
  const minY = Math.min(...ys) - padding
  const width = Math.max(...xs) - minX + padding
  const height = Math.max(...ys) - minY + padding
  const myTurn = game.current_player === playerId && !game.winner
  const playerOrder = Object.keys(game.players)
  const ownTile = tiles.get(game.positions[playerId ?? ''])
  const home = ownTile ? { x: (ownTile.x - minX) * 48, y: (ownTile.y - minY) * 48 } : { x: 80, y: 80 }
  const focusedTile = tiles.get(game.positions[followedPlayer ?? '']) ?? ownTile
  const focus = focusedTile ? { x: (focusedTile.x - minX) * 48, y: (focusedTile.y - minY) * 48,
    id: `${followedPlayer}:${game.die ?? 'waiting'}` } : { ...home, id: null }
  let moveFrame
  if (myTurn && game.die !== null && game.valid_moves.length && ownTile) {
    const choices = [ownTile, ...game.valid_moves.map(id => tiles.get(id)!)]
    const left = Math.min(...choices.map(tile => tile.x))
    const right = Math.max(...choices.map(tile => tile.x))
    const top = Math.min(...choices.map(tile => tile.y))
    const bottom = Math.max(...choices.map(tile => tile.y))
    moveFrame = { x: ((left + right) / 2 - minX) * 48, y: ((top + bottom) / 2 - minY) * 48,
      width: (right - left) * 48 + 72, height: (bottom - top) * 48 + 72, id: focus.id }
  }
  return <BoardViewport key={String(mobile)} home={home} focus={moveFrame ?? focus} onHome={inspect} onInteraction={inspect}
    overlay={<ChallengeCategories categories={categories} hasCurse={!!game.definition.curse} />}>
      <svg className="board" viewBox={`${minX} ${minY} ${width} ${height}`}
        style={{ width: width * 48, height: height * 48 }}
        role="group" aria-labelledby="board-title board-description">
        <title id="board-title">Game board</title>
        <desc id="board-description">{mobile
          ? 'Each player has a marked start. Paths lead down to the finish.'
          : 'Players start on the left. Paths lead to the finish on the right.'} Special shapes and ? mark surprise messages. Skulls mark curse tiles and the cursed player. Open Llegenda for the legend.</desc>
        <ThemeArtwork theme={theme} scene="board" tiles={displayTiles} edges={board.edges} categories={categories} />
        {board.edges.map((edge) => {
          const source = tiles.get(edge.source)!
          const target = tiles.get(edge.target)!
          return <line key={`${edge.source}-${edge.target}`} x1={source.x} y1={source.y}
            x2={target.x} y2={target.y} className="board-edge" />
        })}
        {displayTiles.map((tile) => {
          const owner = starts.get(tile.id)
          const category = categoryById.get(tile.challenge_category ?? '')
          const label = tile.type === 'finish' ? 'Finish' : owner ? game.players[owner] : ''
          const description = tile.curse ? 'Casella de maledicció' : tile.challenge ? `Surprise message${category ? `: ${category.name}` : ''}` : label || tile.id
          const selectable = !!myTurn && !disabled && game.valid_moves.includes(tile.id)
          const tilePath = themes[theme]?.tilePaths?.[tile.type]
          const tileProps = {
            className: `board-tile ${tile.type}${tile.challenge ? ' challenge-tile' : ''}${category ? ' category-tile' : ''}${tile.curse ? ' curse-tile' : ''}${owner === playerId ? ' own-start' : ''}${selectable ? ' reachable' : ''}`,
            role: selectable ? 'button' as const : undefined,
            tabIndex: selectable ? 0 : undefined,
            'aria-label': selectable ? `Move to ${description}` : undefined,
            onClick: (event: MouseEvent<SVGElement>) => { if (selectable) selectTile(event, tile.id) },
            onKeyDown: (event: KeyboardEvent<SVGElement>) => {
              if (selectable && (event.key === 'Enter' || event.key === ' ')) {
                event.preventDefault()
                onMove(tile.id)
              }
            },
          }
          return (
            <g key={tile.id}>
              {category ? <path {...tileProps} d={categoryShapePaths[category.shape]}
                data-category={category.id} style={{ fill: category.color }}
                transform={`translate(${tile.x} ${tile.y})`}>
                <title>{description}</title>
              </path> : tile.curse ? <circle {...tileProps} cx={tile.x} cy={tile.y} r={0.48}>
                <title>{description}</title>
              </circle> : tilePath ? <path {...tileProps} d={tilePath} transform={`translate(${tile.x} ${tile.y})`}>
                <title>{description}</title>
              </path> : <rect {...tileProps} x={tile.x - 0.45} y={tile.y - 0.45}
                width={0.9} height={0.9} rx={0.12}
                transform={`rotate(${tile.rotation} ${tile.x} ${tile.y})`}>
                <title>{description}</title>
              </rect>}
              {tile.challenge && !category && <text x={tile.x} y={tile.y} textAnchor="middle" dominantBaseline="central"
                className="challenge-marker" aria-hidden="true">?</text>}
              {tile.curse && <text x={tile.x} y={tile.y} textAnchor="middle" dominantBaseline="central"
                className="curse-marker" aria-hidden="true">☠</text>}
              {label && <text x={tile.x} y={tile.y - 0.65} textAnchor="middle"
                className="board-label">{label}{owner === playerId ? ' (you)' : ''}</text>}
            </g>
          )
        })}
        <ThemeArtwork theme={theme} scene="tokens" tiles={displayTiles} edges={board.edges} categories={categories} />
        {Object.entries(game.positions).map(([id, tileId]) => {
          const tile = tiles.get(tileId)!
          const occupants = Object.keys(game.positions).filter((key) => game.positions[key] === tileId)
          const index = occupants.indexOf(id)
          const offset = (index - (occupants.length - 1) / 2) * Math.min(0.24, 0.5 / occupants.length)
          const cursed = game.active_curse?.player_id === id
          const active = game.current_player === id || game.winner === id
          return <g key={id} className={`player-piece${active ? ' active-piece' : ''}${id === playerId ? ' own-piece' : ''}`}
            data-player={id} style={{ '--player-hue': playerOrder.indexOf(id) * 137.5 % 360,
              transform: `translate(${tile.x + offset}px, ${tile.y}px)` } as CSSProperties}>
            <circle className="piece-halo" r={0.34} />
            <circle r={0.23}
              className={`piece-body${cursed ? ' curse-holder' : ''}`}>
              <title>{game.players[id]}{id === playerId ? ' (you)' : ''}{cursed ? ' — maledicció' : ''}</title>
            </circle>
            <text className="piece-initials" textAnchor="middle" dominantBaseline="central" aria-hidden="true">
              {game.players[id].trim().slice(0, 2).toUpperCase()}
            </text>
            {tileId !== board.starts[id] && (active || id === playerId || id === followedPlayer) && <text className="piece-label" y={-0.52} textAnchor="middle">
              {game.players[id]}{id === playerId ? ' (you)' : ''}
            </text>}
            {cursed && <text x={0.28} y={-0.27} textAnchor="middle"
              className="curse-player-marker" aria-hidden="true">☠</text>}
          </g>
        })}
      </svg>
  </BoardViewport>
}
