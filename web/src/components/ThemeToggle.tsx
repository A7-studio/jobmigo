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
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border-strong bg-surface px-3 font-bold text-ink hover:bg-surface-muted ${className}`}
    >
      <span aria-hidden="true">{dark ? '☀' : '☾'}</span>
      {dark ? 'Light mode' : 'Dark mode'}
    </button>
  )
}
