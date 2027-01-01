import { Link } from '@tanstack/react-router'
import { BTN } from '#/components/cv/parts'
import { passView } from '#/lib/me-view'
import type { Usage } from '#/lib/usage-api'
import { CARD_BOX } from './row'

/** The pass: the days and the work still left on it. */
export function PassCard({ usage }: { usage: Usage | undefined }) {
  if (!usage) {
    return (
      <Link to="/billing" className={`${BTN} w-full`}>
        See your pass
      </Link>
    )
  }
  const { name, big, ends, left, paid } = passView(usage)
  return (
    <section aria-labelledby="your-pass" className={`${CARD_BOX} p-5 sm:p-6`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="your-pass" className="font-bold text-ink">
          {name}
        </h2>
        {ends ? <p className="text-sm text-muted">{ends}</p> : null}
      </div>
      {big ? (
        <p className="mt-1 font-display text-4xl leading-tight font-bold text-ink">
          {big}
        </p>
      ) : null}
      <ul className="mt-4 flex flex-col gap-4">
        {left.map((item) => (
          <li key={item.label}>
            <p className="flex justify-between gap-4 text-[15px] text-body">
              <span className="min-w-0">{item.label}</span>
              <strong className="shrink-0 text-ink">
                {item.left} of {item.of} left
              </strong>
            </p>
            <div
              aria-hidden="true"
              className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-sunken"
            >
              <div
                className="h-full rounded-full bg-accent-strong"
                style={{ width: `${(item.left / item.of) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      <Link to="/billing" className={`${BTN} mt-5 w-full`}>
        {paid ? 'Add more days' : 'See the passes'}
      </Link>
    </section>
  )
}
