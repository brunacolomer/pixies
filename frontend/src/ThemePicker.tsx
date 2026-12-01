import { themes } from './themes'
import type { ThemeName } from './themes'

export default function ThemePicker({ value, onChange }: { value: ThemeName; onChange: (theme: ThemeName) => void }) {
  return <label className="theme-selector">Appearance on this device
    <select value={value} onChange={event => onChange(event.target.value)}>
      {Object.entries(themes).map(([id, theme]) => <option key={id} value={id}>{theme.name}</option>)}
    </select>
  </label>
}
