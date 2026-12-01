import { themes } from './themes'
import type { ThemeName } from './themes'
import type { ArtworkProps } from './themes/types'

export default function ThemeArtwork({ theme, ...props }: ArtworkProps & { theme: ThemeName }) {
  const Artwork = themes[theme]?.Artwork
  return Artwork ? <Artwork {...props} /> : null
}
