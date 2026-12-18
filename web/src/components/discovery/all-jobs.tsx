import type { BrowseResult } from '#/lib/discovery-api'
import { MatchCard } from './match-card'
import type { Decide } from './match-card'
import { Pager } from './matches-grid'

/**
 * Every job the search found that fits your roles, filtered, sorted and paged by the
 * server. Jobs nearby that fit none of your roles wait behind a button.
 */
export function AllJobs({
  data,
  busy,
  decide,
  country = '',
  others,
  onOthers,
  onPage,
}: {
  data: BrowseResult
  busy: boolean
  decide: Decide
  country?: string
  others: boolean
  onOthers: (next: boolean) => void
  onPage: (next: number) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      {data.items.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4">
          {data.items.map((m) => (
            <MatchCard
              key={m.id}
              match={m}
              busy={busy}
              decide={decide}
              country={country}
            />
          ))}
        </ul>
      ) : null}
      <Pager page={data.page} pages={data.pages} onPage={onPage} />
      {data.others > 0 || others ? (
        <button
          type="button"
          className="self-center min-h-10 rounded-full border border-border-strong px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
          onClick={() => onOthers(!others)}
        >
          {others
            ? 'Hide jobs outside your roles'
            : `Show ${data.others} other ${data.others === 1 ? 'job' : 'jobs'} near you, outside your roles`}
        </button>
      ) : null}
    </div>
  )
}
