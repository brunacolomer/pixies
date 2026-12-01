import type { ChallengeShape } from './socket'

export const categoryShapePaths: Record<ChallengeShape, string> = {
  square: 'M-.45,-.45 H.45 V.45 H-.45 Z',
  circle: 'M-.45,0 A.45,.45 0 1,0 .45,0 A.45,.45 0 1,0 -.45,0 Z',
  star: 'M0,-.53 L.14,-.19 L.5,-.16 L.23,.07 L.31,.43 L0,.25 L-.31,.43 L-.23,.07 L-.5,-.16 L-.14,-.19 Z',
  diamond: 'M0,-.53 L.48,0 L0,.53 L-.48,0 Z',
  triangle: 'M0,-.5 L.5,.42 H-.5 Z',
}
