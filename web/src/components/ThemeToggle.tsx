import { useEffect, useState } from 'react'
import { applyTheme, currentTheme } from '#/lib/theme'
import type { Theme } from '#/lib/theme'

/** Whether the page is dark, and the way to change it. False until it is known. */
export function useDark() {
  const [theme, setTheme] = useState<Theme | null>(null)
  useEffect(() => setTheme(currentTheme()), [])
  const set = (on: boolean) => {
    const next: Theme = on ? 'dark' : 'light'
    applyTheme(next)
    setTheme(next)
  }
  return [theme === 'dark', set] as const
}

/** One switch between light and dark. The first visit follows the device. */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const [dark, setDark] = useDark()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      onClick={() => setDark(!dark)}
      aria-label="Dark mode"
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`inline-flex size-11 items-center justify-center text-muted hover:text-ink ${className}`}
    >
      <svg
        width={20}
        height={20}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {dark ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" />
          </>
        ) : (
          <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />
        )}
      </svg>
    </button>
  )
}
