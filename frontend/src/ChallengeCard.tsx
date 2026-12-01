import { useEffect, useId, useRef } from 'react'
import type { CSSProperties } from 'react'
import type { ChallengeCategory, GameState } from './socket'
import type { ThemeName } from './themes'
import { CategorySymbol } from './ChallengeCategories'
import ThemeArtwork from './ThemeArtwork'

export default function ChallengeCard({ challenge, category, playerName, myTurn, connected, pending,
  menuOpen, connectionMessage, error, theme, onResolve }: {
  challenge: NonNullable<GameState['pending_challenge']>
  category: ChallengeCategory | undefined
  playerName: string
  myTurn: boolean
  connected: boolean
  pending: boolean
  menuOpen: boolean
  connectionMessage: string
  error: string
  theme: ThemeName
  onResolve: (outcome: 'done' | 'skip') => void
}) {
  const card = useRef<HTMLElement>(null)
  const titleId = useId()
  const textId = useId()
  useEffect(() => {
    const previous = document.activeElement
    // The card announces itself without focusing a button that could resolve it accidentally.
    if (!menuOpen) card.current?.focus({ preventScroll: true })
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected && document.activeElement === document.body) {
        previous.focus({ preventScroll: true })
      }
    }
  }, [challenge.id, menuOpen])

  const symbol = category ? <CategorySymbol category={category} /> : <span aria-hidden="true">✳</span>
  return <div className="challenge-stage">
    <section ref={card} className="challenge-card" role="dialog" tabIndex={-1}
      aria-labelledby={titleId} aria-describedby={textId} aria-busy={myTurn && pending}
      data-challenge-id={challenge.id}
      style={category ? { '--challenge-color': category.color } as CSSProperties : undefined}>
      <div className="challenge-card-face">
        <div className="challenge-card-topline">
          <span>CARTA SORPRESA</span><span>{myTurn ? 'EL TEU TORN' : playerName}</span>
        </div>
        <div className="challenge-art" aria-hidden="true">
          <ThemeArtwork theme={theme} scene="challenge" />
          <span className="challenge-corner">{symbol}</span>
          <span className="challenge-emblem">{symbol}</span>
          <span className="challenge-corner challenge-corner-end">{symbol}</span>
        </div>
        <div className="challenge-card-content">
          <p className="challenge-player">Casella de <strong>{playerName}</strong>{myTurn ? ' · tu' : ''}</p>
          <h2 id={titleId}>{category?.name ?? 'El repte inesperat'}</h2>
          <p id={textId} className="challenge-text">{challenge.text}</p>
          {category?.description && <p className="category-instructions">{category.description}</p>}
          {!connected && <p role="status">{connectionMessage}</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <div className="challenge-card-bottom">
          <p className="challenge-penalty">{challenge.skip_penalty?.type === 'skip_turn'
            ? 'Si passes, perds el pròxim torn, sense tirar el dau.'
            : challenge.skip_penalty?.type === 'move_back'
              ? `Si passes, retrocedeixes ${challenge.skip_penalty.steps} caselles, com a màxim fins a la teva sortida.`
              : 'Pots passar sense penalització.'}</p>
          {myTurn ? <div className="challenge-actions">
            <button disabled={!connected || pending || menuOpen} onClick={() => onResolve('done')}>
              <span aria-hidden="true">✦ </span>Fet
            </button>
            <button className="secondary" disabled={!connected || pending || menuOpen} onClick={() => onResolve('skip')}>Passo</button>
          </div> : <p className="challenge-waiting" role="status">{playerName} està fent el repte…</p>}
          <div className="challenge-edition" aria-hidden="true"><span>PIXIES</span><span>✳</span><span>L’IMPREVIST ES JUGA</span></div>
        </div>
      </div>
    </section>
  </div>
}
