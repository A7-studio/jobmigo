import { useQuery } from '@tanstack/react-query'
import {
  getUsage,
  fillPercent,
  planName,
  renewalNote,
  usedOf,
} from '#/lib/usage-api'

/** What has been used this month, in things a person recognises, against their plan. */
export function UsageCard() {
  const usage = useQuery({
    queryKey: ['usage'],
    queryFn: async () => {
      const result = await getUsage()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
  })
  return (
    <section
      aria-labelledby="usage-heading"
      className="rounded-2xl border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="usage-heading"
          className="font-display text-lg font-bold text-ink"
        >
          Your allowance
        </h2>
        {usage.data ? (
          <span className="text-sm font-semibold text-accent-soft-ink">
            {planName(usage.data.plan)}
          </span>
        ) : null}
      </div>
      {usage.isPending ? (
        <div
          aria-busy="true"
          aria-label="Loading your usage"
          className="mt-3 h-24 animate-pulse rounded-xl bg-surface-sunken"
        />
      ) : usage.isError ? (
        <p className="mt-2 text-sm text-muted">
          We could not load your usage just now.
        </p>
      ) : (
        <>
          <ul className="mt-3 flex flex-col gap-3">
            {/* Work the plan does not include has nothing to show here. */}
            {usage.data.items
              .filter((item) => item.limit > 0)
              .map((item) => (
                <li key={item.workflow}>
                  <div className="flex justify-between text-sm text-ink">
                    <span>{item.label}</span>
                    <span className="font-semibold">{usedOf(item)}</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={item.label}
                    aria-valuemin={0}
                    aria-valuemax={item.limitWhole}
                    aria-valuenow={item.usedWhole}
                    className="mt-1 h-2 overflow-hidden rounded-full bg-surface-sunken"
                  >
                    <div
                      className={`h-full rounded-full ${fillPercent(item) >= 90 ? 'bg-bad-ink' : 'bg-accent-strong'}`}
                      style={{ width: `${fillPercent(item)}%` }}
                    />
                  </div>
                </li>
              ))}
          </ul>
          <p className="mt-3 text-xs text-faint">
            {renewalNote(usage.data)} A fit check or a CV you have already made
            is free to open again.
          </p>
        </>
      )}
    </section>
  )
}
