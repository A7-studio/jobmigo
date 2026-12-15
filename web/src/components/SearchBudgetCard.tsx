import { useQuery } from '@tanstack/react-query'
import { getSearchBudget } from '#/lib/admin-api'

const CARD = 'rounded-2xl border border-border bg-surface p-5'

/** Searches the shared Google key has made this month, split by kind. */
export function SearchBudgetCard() {
  const report = useQuery({
    queryKey: ['search-budget'],
    retry: false,
    queryFn: async () => {
      const result = await getSearchBudget()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
  })
  const data = report.data
  if (report.isPending || report.isError || !data) return null
  return (
    <section aria-labelledby="search-budget" className={CARD}>
      <h2
        id="search-budget"
        className="font-display text-lg font-bold text-ink"
      >
        Google searches this month
      </h2>
      <p className="mt-1 text-sm text-muted">
        {data.used} used, {data.left} left of {data.limit} ({data.month}).
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-faint">Google Jobs</dt>
          <dd className="font-bold text-ink">{data.googleJobs}</dd>
        </div>
        <div>
          <dt className="text-faint">Company board searches</dt>
          <dd className="font-bold text-ink">{data.siteSearches}</dd>
        </div>
      </dl>
    </section>
  )
}
