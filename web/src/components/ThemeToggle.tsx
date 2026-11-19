import { useEffect, useState } from 'react'
import { applyTheme, currentTheme } from '#/lib/theme'
import type { Theme } from '#/lib/theme'

/** One switch between light and dark. The first visit follows the device. */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const [theme, setTheme] = useState<Theme | null>(null)
  useEffect(() => setTheme(currentTheme()), [])
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      onClick={() => {
        const next: Theme = dark ? 'light' : 'dark'
        applyTheme(next)
        setTheme(next)
      }}
      aria-label="Dark mode"
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`inline-flex size-11 items-center justify-center rounded-full border border-border-strong bg-surface text-lg text-ink hover:bg-surface-muted ${className}`}
    >
      <span aria-hidden="true">{dark ? '☀' : '☾'}</span>
    </button>
  )
}
