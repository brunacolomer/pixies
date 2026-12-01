import type { ArtworkProps } from '../types'
import type { ChallengeShape } from '../../socket'
import { categoryShapePaths } from '../../challengeShapes'

const rose = 'M0-.3 .045-.09 .21-.21 .09-.045 .3 0 .09.045 .21.21 .045.09 0 .3-.045.09-.21.21-.09.045-.3 0-.09-.045-.21-.21-.045-.09Z'

// Exploration illustrations decorate category shapes; they add no effects or rules.
function ExplorerIcon({ shape }: { shape: ChallengeShape }) {
  switch (shape) {
    case 'diamond': return <g fill="#a08cdb">
      <path d="m-.18 .16-.08-.2 .09-.11 .1.16Zm.04.02-.01-.32 .1-.14 .1.17-.05.28Z" />
      <path d="m.02.18.11-.22 .13-.02-.03.19Z" fill="#d5b9ef" />
      <path d="M.08-.26.03.1m.13-.19-.02.24m-.3-.26.09.26" fill="none" />
    </g>
    case 'circle': return <g fill="#e99b3f">
      <path d="M-.09-.17v-.05q.09-.1.18 0v.05M-.19-.08Q-.19-.18-.08-.18H.08q.11 0 .11.1v.23q0 .07-.07.07h-.24q-.07 0-.07-.07Z" />
      <path d="M-.12.02h.24v.14h-.24Zm-.07-.04h.38M-.03-.1h.06v.08h-.06Z" fill="#f7cb6c" />
      <path d="M-.09.06v.07M.09.06v.07" fill="none" />
    </g>
    case 'triangle': return <g>
      <path d="m-.25.2.25-.4.25.4Z" fill="#f4c168" />
      <path d="m-.13.2.13-.27.13.27Z" fill="#198c88" />
      <path d="M0-.2V.2" fill="none" /><path d="m0-.25.12-.04-.03.09L0-.17Z" fill="#e46c59" />
    </g>
    case 'square': return <g fill="#e6a14a">
      <path d="M-.23-.03q0-.15.13-.15H.1q.13 0 .13.15v.23h-.46Z" />
      <path d="M-.23-.02h.46M-.16-.15V.2M.16-.15V.2" fill="none" />
      <path d="M-.05-.04h.1v.13h-.1Z" fill="#ffe195" /><circle cy=".015" r=".017" fill="#714226" stroke="none" />
    </g>
    case 'star': return <g>
      <path d="M-.08-.17v-.08h.16v.08M-.16-.14h.32L.12.19h-.24ZM-.19.2h.38M-.17-.15h.34" fill="#72b799" />
      <path d="M-.08-.08h.16L.06.14h-.12Z" fill="#ffdf74" />
      <path d="m0 .1-.035-.055L0-.03.035.045Z" fill="#ee9741" strokeWidth=".015" />
    </g>
  }
}

export default function BoardTokens({ tiles, categories }: Extract<ArtworkProps, { scene: 'tokens' }>) {
  const categoryById = new Map(categories.map(category => [category.id, category]))
  return <g className="atlas-token-art" aria-hidden="true" pointerEvents="none">
    {tiles.map(tile => {
      const category = categoryById.get(tile.challenge_category ?? '')
      return <g key={tile.id} transform={`translate(${tile.x} ${tile.y})`}>
        {category ? <>
          <path d={categoryShapePaths[category.shape]} transform="scale(.77)" fill="#fff0c1" stroke="#754b2d" strokeWidth=".025" />
          <g className="atlas-explorer-icon"><ExplorerIcon shape={category.shape} /></g>
        </> : tile.curse ? <circle r=".39" className="atlas-token-engraving" /> : <>
          <circle r=".39" className="atlas-token-engraving" />
          {tile.type === 'start' ? <g stroke="#623c27" strokeWidth=".027" strokeLinejoin="round">
            <path d="M-.12.24V-.24" /><path d="m-.1-.22.15-.04.15.08-.06.14-.13-.06-.11.03Z" fill="#e95c49" />
            <path d="M-.2.25h.17" />
          </g> : tile.type === 'finish' ? <g stroke="#744328" strokeWidth=".025" strokeLinejoin="round">
            <path d="m-.26.19.19-.35.13.18.08-.1.16.27Z" fill="#346b68" />
            <path d="m-.15-.02.08-.14.1.14-.08-.03-.04.06Z" fill="#fff1cd" />
          </g> : !tile.challenge && <path d={rose} fill="#b87530" stroke="#f9d487" strokeWidth=".012" />}
        </>}
      </g>
    })}
  </g>
}
