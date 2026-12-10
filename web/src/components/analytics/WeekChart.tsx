import { useState } from 'react'
import type { Week } from '#/lib/analytics-view'

// Pixels. Only x positions are percentages, so bars keep their width on any screen.
const TOP = 20
const BASE = 140
const HALF = 12
const ROUND = 4

const label = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  })

const sent = (n: number) => `${n} ${n === 1 ? 'application' : 'applications'}`

/** A column with a rounded top and a square foot on the baseline. */
function column(top: number): string {
  const r = Math.min(ROUND, BASE - top)
  return `M${-HALF} ${BASE}V${top + r}Q${-HALF} ${top} ${-HALF + r} ${top}H${HALF - r}Q${HALF} ${top} ${HALF} ${top + r}V${BASE}Z`
}

export function WeekChart({ weeks }: { weeks: Week[] }) {
  const [active, setActive] = useState<number | null>(null)
  const last = weeks.length - 1
  const max = Math.max(1, ...weeks.map((w) => w.count))
  const peak = weeks.findIndex((w) => w.count === max)
  const shown = weeks[active ?? last]

  return (
    <div className="flex flex-col gap-2">
      <p aria-live="polite" className="text-sm text-muted">
        Week of {label(shown.start)}:{' '}
        <span className="font-bold text-ink">{sent(shown.count)}</span>
      </p>
      <svg
        width="100%"
        height={BASE + 24}
        role="group"
        aria-label="Applications per week"
        onPointerLeave={() => setActive(null)}
      >
        <line x1="0" x2="100%" y1={BASE} y2={BASE} className="stroke-border" />
        {weeks.map((week, i) => {
          const top = BASE - Math.round((week.count / max) * (BASE - TOP))
          const labelled = week.count > 0 && [last, peak, active].includes(i)
          return (
            <svg
              key={week.start}
              x={`${((i + 0.5) / weeks.length) * 100}%`}
              overflow="visible"
            >
              <g
                tabIndex={0}
                role="img"
                aria-label={`Week of ${label(week.start)}: ${sent(week.count)}`}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              >
                {/* Wider and taller than the column, so it is easy to point at. */}
                <rect x={-18} width={36} height={BASE} fill="transparent" />
                {week.count > 0 ? (
                  <path
                    d={column(top)}
                    className={
                      active === i
                        ? 'fill-accent-strong-hover'
                        : 'fill-accent-strong'
                    }
                  />
                ) : null}
                {labelled ? (
                  <text
                    y={top - 6}
                    textAnchor="middle"
                    className="fill-ink text-xs font-bold"
                  >
                    {week.count}
                  </text>
                ) : null}
              </g>
              {/* Every other week, so dates do not collide on a phone. */}
              {(last - i) % 2 === 0 ? (
                <text
                  y={BASE + 18}
                  textAnchor="middle"
                  className="fill-faint text-[11px]"
                >
                  {label(week.start)}
                </text>
              ) : null}
            </svg>
          )
        })}
      </svg>
      <details className="text-sm text-muted">
        <summary className="min-h-11 cursor-pointer content-center font-bold">
          Show as a table
        </summary>
        <table className="w-full max-w-xs tabular-nums">
          <thead>
            <tr className="text-left">
              <th className="py-1 font-bold">Week of</th>
              <th className="py-1 text-right font-bold">Applications</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week.start}>
                <td className="py-1">{label(week.start)}</td>
                <td className="py-1 text-right">{week.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
