import './base.css'
import type { ComponentType } from 'react'
import type { ArtworkProps } from './types'
import type { Tile } from '../socket'

type ThemeManifest = { name: string; tilePaths?: Partial<Record<Tile['type'], string>> }
const manifests = import.meta.glob<ThemeManifest>('./*/theme.json', { eager: true, import: 'default' })
const styles = import.meta.glob('./*/theme.css', { eager: true })
const artwork = import.meta.glob<{ default: ComponentType<ArtworkProps> }>('./*/art.tsx', { eager: true })

export const themes = Object.fromEntries(Object.entries(manifests).map(([path, manifest]) => {
  const id = path.split('/')[1]
  if (typeof manifest.name !== 'string' || !manifest.name.trim() || !Object.hasOwn(styles, `./${id}/theme.css`)) {
    throw new Error(`Incomplete theme pack: ${id}`)
  }
  if (manifest.tilePaths && (typeof manifest.tilePaths !== 'object' || Object.entries(manifest.tilePaths).some(([type, path]) =>
    !['normal', 'start', 'finish'].includes(type) || typeof path !== 'string' || !path.startsWith('M') || path.length > 4000))) {
    throw new Error(`Invalid tile paths: ${id}`)
  }
  return [id, { ...manifest, Artwork: artwork[`./${id}/art.tsx`]?.default }]
}))

export type ThemeName = string

export function savedTheme(): ThemeName {
  try {
    const saved = localStorage.getItem('pixies.theme')
    if (saved && Object.hasOwn(themes, saved)) return saved
  } catch { /* A restricted browser can still change themes for this visit. */ }
  return 'atlas'
}

export function applyTheme(name: ThemeName) {
  const selected = Object.hasOwn(themes, name) ? name : 'atlas'
  document.documentElement.dataset.theme = selected
  try { localStorage.setItem('pixies.theme', selected) } catch { /* Keep the current appearance without persistence. */ }
}
