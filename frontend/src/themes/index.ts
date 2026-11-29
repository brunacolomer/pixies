import { defaultTheme } from './default'
import { darkTheme } from './dark'
import { oceanTheme } from './ocean'
import { forestTheme } from './forest'
import { retroTheme } from './retro'

export type ThemeName = 'default' | 'dark' | 'ocean' | 'forest' | 'retro'

export interface Theme {
  name: string
  colors: {
    bg: string
    surface: string
    text: string
    border: string
    primary: string
    primaryText: string
    accent: string
  }
  board: {
    tileBg: string
    tileBorder: string
    startBg: string
    finishBg: string
    edgeColor: string
  }
  animation: {
    diceShakeDuration: string
    diceShakeRotationStart: string
    diceShakeRotationEnd: string
  }
}

export const themes: Record<ThemeName, Theme> = {
  default: defaultTheme,
  dark: darkTheme,
  ocean: oceanTheme,
  forest: forestTheme,
  retro: retroTheme
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement

  root.style.setProperty('--bg-color', theme.colors.bg)
  root.style.setProperty('--surface-color', theme.colors.surface)
  root.style.setProperty('--text-color', theme.colors.text)
  root.style.setProperty('--border-color', theme.colors.border)
  root.style.setProperty('--primary-color', theme.colors.primary)
  root.style.setProperty('--primary-text', theme.colors.primaryText)
  root.style.setProperty('--accent-color', theme.colors.accent)
  root.style.colorScheme = theme.name === 'dark' ? 'dark' : 'light'

  const board = theme.board
  root.style.setProperty('--tile-bg', board.tileBg)
  root.style.setProperty('--tile-border', board.tileBorder)
  root.style.setProperty('--start-bg', board.startBg)
  root.style.setProperty('--finish-bg', board.finishBg)
  root.style.setProperty('--edge-color', board.edgeColor)

  const anim = theme.animation
  root.style.setProperty('--dice-shake-duration', anim.diceShakeDuration)
  root.style.setProperty('--dice-shake-rotation-start', anim.diceShakeRotationStart)
  root.style.setProperty('--dice-shake-rotation-end', anim.diceShakeRotationEnd)
}
