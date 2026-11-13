import { useEffect } from 'react'
import { Migo } from '#/components/Migo'
import { useCelebrations } from '#/lib/celebrations'

const SHOW_FOR_MS = 9000
const PIECES = Array.from({ length: 28 }, (_, i) => i)
const COLOURS = ['#D97757', '#2F7D5B', '#E8B84A', '#5B7FD9', '#C85A8E']

/**
 * A moment worth marking, at the top of the page. It never takes focus and goes by itself.
 * Confetti is only for the wins, and it is switched off for anyone who asks for less motion.
 */
export function Celebration() {
  const { moment, dismiss } = useCelebrations()
  const id = moment?.id

  useEffect(() => {
    if (id === undefined) return
    const timer = setTimeout(dismiss, SHOW_FOR_MS)
    return () => clearTimeout(timer)
  }, [id, dismiss])

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[22vh] z-50 flex justify-center px-4"
    >
      {moment ? (
        <div
          key={moment.id}
          className="toast-in pointer-events-auto relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface p-5 shadow-xl"
        >
          {moment.confetti ? (
            <div aria-hidden="true" className="confetti">
              {PIECES.map((i) => (
                <span
                  key={i}
                  style={{
                    left: `${(i * 37) % 100}%`,
                    background: COLOURS[i % COLOURS.length],
                    animationDelay: `${(i % 7) * 0.12}s`,
                    animationDuration: `${2.4 + (i % 5) * 0.3}s`,
                  }}
                />
              ))}
            </div>
          ) : null}
          <div className="relative flex items-start gap-3">
            <Migo size={44} joy={moment.confetti} className="shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg font-bold text-ink">
                {moment.title}
              </p>
              <p className="mt-1 text-sm text-muted">{moment.body}</p>
              <button
                type="button"
                onClick={dismiss}
                className="mt-2 inline-flex min-h-9 items-center rounded-full border border-border-strong px-4 text-sm font-bold text-ink hover:bg-surface-muted"
              >
                {moment.confetti ? 'Thank you' : 'OK'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
