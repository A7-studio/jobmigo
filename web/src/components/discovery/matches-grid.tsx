import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '#/components/ui/icons'
import { IconButton } from '#/components/ui/icon-button'
import type { Match } from '#/lib/discovery-api'
import {
  NO_FILTERS,
  filterMatches,
  filtersActive,
  paginate,
  sortMatches,
  sourceLabel,
  sourcesIn,
} from '#/lib/discovery-view'
import type { Filters } from '#/lib/discovery-view'
import { MatchCard } from './match-card'
import type { Decide } from './match-card'

const FIELD =
  'min-h-11 rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink'

/**
 * The jobs the search found, as a grid that scrolls by itself, with a search box, filters
 * and pages. The page around it stays put, so the rest of Today is never pushed away.
 */
export function MatchesGrid({
  matches,
  busy,
  decide,
  emptyNote,
}: {
  matches: readonly Match[]
  busy: boolean
  decide: Decide
  emptyNote: string
}) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [page, setPage] = useState(1)
  const scroller = useRef<HTMLDivElement>(null)

  const change = (next: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...next }))
    setPage(1)
  }
  const narrowed = useMemo(
    () => sortMatches(filterMatches(matches, filters), filters.sort),
    [matches, filters],
  )
  const view = paginate(narrowed, page)
  const sources = sourcesIn(matches)

  // A new page starts at the top of the grid.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [view.page])

  const active = filtersActive(filters)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs font-bold text-muted">
          Search these jobs
          <span className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint">
              <Icon name="search" size={18} />
            </span>
            <input
              type="search"
              value={filters.query}
              placeholder="Role, company or place"
              onChange={(e) => change({ query: e.target.value })}
              className={`${FIELD} w-full pl-10 font-normal`}
            />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold text-muted">
          Fit
          <select
            className={FIELD}
            value={filters.fit}
            onChange={(e) => change({ fit: e.target.value as Filters['fit'] })}
          >
            <option value="any">Any fit</option>
            <option value="strong">Strong</option>
            <option value="good">Good</option>
            <option value="possible">Possible</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold text-muted">
          Posted
          <select
            className={FIELD}
            value={String(filters.days)}
            onChange={(e) =>
              change({ days: Number(e.target.value) as Filters['days'] })
            }
          >
            <option value="0">Any time</option>
            <option value="3">Last 3 days</option>
            <option value="7">Last 7 days</option>
          </select>
        </label>
        {sources.length > 1 ? (
          <label className="flex flex-col gap-1 text-xs font-bold text-muted">
            From
            <select
              className={FIELD}
              value={filters.source}
              onChange={(e) => change({ source: e.target.value })}
            >
              <option value="any">Everywhere</option>
              {sources.map((s) => (
                <option key={s} value={s}>
                  {sourceLabel(s)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="flex flex-col gap-1 text-xs font-bold text-muted">
          Order
          <select
            className={FIELD}
            value={filters.sort}
            onChange={(e) =>
              change({ sort: e.target.value as Filters['sort'] })
            }
          >
            <option value="best">Best match</option>
            <option value="newest">Newest</option>
          </select>
        </label>
        {active ? (
          <button
            type="button"
            onClick={() => {
              setFilters((f) => ({ ...NO_FILTERS, sort: f.sort }))
              setPage(1)
            }}
            className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-accent-soft-ink underline"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      <p role="status" aria-live="polite" className="text-sm text-muted">
        {matches.length === 0
          ? emptyNote
          : view.total === 0
            ? 'No jobs match. Try fewer words or clear the filters.'
            : `Showing ${view.from}–${view.to} of ${view.total}${
                active ? ` (${matches.length} in all)` : ''
              }`}
      </p>

      {view.total > 0 ? (
        <div
          ref={scroller}
          role="region"
          aria-label="Jobs for you"
          tabIndex={0}
          className="max-h-[70vh] overflow-y-auto rounded-2xl pr-1 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4">
            {view.items.map((m, i) => (
              <MatchCard
                key={m.id}
                match={m}
                busy={busy}
                decide={decide}
                first={view.page === 1 && i === 0}
              />
            ))}
          </ul>
        </div>
      ) : null}

      {view.pages > 1 ? (
        <nav
          aria-label="Pages of jobs"
          className="flex items-center justify-center gap-3"
        >
          <IconButton
            small
            icon="chevron-left"
            label="Previous page"
            disabled={view.page === 1}
            onClick={() => setPage(view.page - 1)}
          />
          <span className="text-sm font-semibold text-ink">
            Page {view.page} of {view.pages}
          </span>
          <IconButton
            small
            icon="chevron-right"
            label="Next page"
            disabled={view.page === view.pages}
            onClick={() => setPage(view.page + 1)}
          />
        </nav>
      ) : null}
    </div>
  )
}
