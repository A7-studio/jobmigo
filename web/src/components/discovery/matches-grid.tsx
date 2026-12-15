import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '#/components/ui/icons'
import { IconButton } from '#/components/ui/icon-button'
import type { Match } from '#/lib/discovery-api'
import {
  JOB_TYPES,
  LEVELS,
  NO_FILTERS,
  PLACES,
  WORK_MODES,
  filterMatches,
  filtersActive,
  paginate,
  siteSearches,
  sortMatches,
  sourceLabel,
  sourcesIn,
  topPicks,
} from '#/lib/discovery-view'
import type { Filters } from '#/lib/discovery-view'
import { loadSaved, persistSaved, savedWith } from '#/lib/saved-filters'
import type { SavedFilter } from '#/lib/saved-filters'
import { MatchCard } from './match-card'
import type { Decide } from './match-card'

const FIELD =
  'min-h-10 rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink'

function Pick<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T | 'any'
  options: { value: T; label: string }[]
  onChange: (next: T | 'any') => void
}) {
  return (
    <label className="flex flex-col text-xs font-bold text-muted">
      <span className="sr-only">{label}</span>
      <select
        className={FIELD}
        value={value}
        onChange={(e) => onChange(e.target.value as T | 'any')}
      >
        <option value="any">Any</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

/** Other sites' own searches, opened in the person's browser; nothing is read from them. */
export function SiteLinks({ words }: { words: string }) {
  return (
    <p className="text-[13px] text-faint">
      Search on their own sites:{' '}
      {siteSearches(words).map((s, i) => (
        <span key={s.label}>
          {i > 0 ? ' · ' : ''}
          <a
            href={s.href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-accent-soft-ink underline"
          >
            {s.label}
          </a>
        </span>
      ))}
    </p>
  )
}

/** Holds the first places in the list while a search is running. */
function SearchingCards() {
  return (
    <>
      <li
        role="status"
        className="flex min-h-56 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border-strong bg-surface p-5 text-center text-sm font-semibold text-ink"
      >
        <span
          aria-hidden="true"
          className="size-7 animate-spin rounded-full border-2 border-border-strong border-t-ink motion-reduce:animate-none"
        />
        Searching job sites. This can take a minute.
      </li>
      {[0, 1].map((n) => (
        <li
          key={n}
          aria-hidden="true"
          className="hidden min-h-56 animate-pulse rounded-2xl bg-surface-sunken motion-reduce:animate-none sm:block"
        />
      ))}
    </>
  )
}

/**
 * The jobs the search found, as a grid with a search box, filters and pages.
 */
export function MatchesGrid({
  matches,
  busy,
  decide,
  emptyNote,
  searching,
  country = '',
}: {
  matches: readonly Match[]
  busy: boolean
  decide: Decide
  emptyNote: string
  searching: boolean
  country?: string
}) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [saved, setSaved] = useState<SavedFilter[]>([])
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  // Read after the first paint: the server has no saved searches to render.
  useEffect(() => setSaved(loadSaved()), [])
  const keep = () => {
    const next = savedWith(saved, name, filters)
    setSaved(next)
    persistSaved(next)
    setNaming(false)
    setName('')
  }
  const forget = (which: string) => {
    const next = saved.filter((s) => s.name !== which)
    setSaved(next)
    persistSaved(next)
  }
  const scroller = useRef<HTMLDivElement>(null)

  const change = (next: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...next }))
    setPage(1)
  }
  // The best fits near you, above the list, while nothing narrows it.
  const picks = useMemo(
    () => (filtersActive(filters) ? [] : topPicks(matches)),
    [matches, filters],
  )
  const narrowed = useMemo(() => {
    const shown = new Set(picks.map((m) => m.id))
    return sortMatches(
      filterMatches(matches, filters).filter((m) => !shown.has(m.id)),
      filters.sort,
    )
  }, [matches, filters, picks])
  const view = paginate(narrowed, page)
  const sources = sourcesIn(matches)

  // A new page starts at the top of the grid (not on first load).
  const firstPage = useRef(true)
  useEffect(() => {
    if (firstPage.current) {
      firstPage.current = false
      return
    }
    scroller.current?.scrollIntoView({ block: 'start' })
  }, [view.page])

  const active = filtersActive(filters)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-56 flex-1 flex-col text-xs font-bold text-muted">
          <span className="sr-only">Search these jobs</span>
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
        <label className="flex flex-col text-xs font-bold text-muted">
          <span className="sr-only">Fit</span>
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
        <label className="flex flex-col text-xs font-bold text-muted">
          <span className="sr-only">Posted</span>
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
            <option value="14">Last 14 days</option>
          </select>
        </label>
        {sources.length > 1 ? (
          <label className="flex flex-col text-xs font-bold text-muted">
            <span className="sr-only">From</span>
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
        <label className="flex flex-col text-xs font-bold text-muted">
          <span className="sr-only">Order</span>
          <select
            className={FIELD}
            value={filters.sort}
            onChange={(e) =>
              change({ sort: e.target.value as Filters['sort'] })
            }
          >
            <option value="foryou">For you (nearest first)</option>
            <option value="best">Best match</option>
            <option value="newest">Newest</option>
          </select>
        </label>
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore((v) => !v)}
          className="inline-flex min-h-10 items-center px-2 text-sm font-bold text-accent-soft-ink underline"
        >
          {more ? 'Fewer filters' : 'More filters'}
        </button>
        {active ? (
          <button
            type="button"
            onClick={() => {
              setFilters((f) => ({ ...NO_FILTERS, sort: f.sort }))
              setPage(1)
            }}
            className="inline-flex min-h-10 items-center px-2 text-sm font-bold text-accent-soft-ink underline"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      {more ? (
        <div className="flex flex-wrap items-center gap-2">
          <Pick
            label="Where"
            value={filters.place}
            options={PLACES}
            onChange={(place) => change({ place })}
          />
          <Pick
            label="Work style"
            value={filters.workMode}
            options={WORK_MODES}
            onChange={(workMode) => change({ workMode })}
          />
          <Pick
            label="Level"
            value={filters.level}
            options={LEVELS}
            onChange={(level) => change({ level })}
          />
          <Pick
            label="Job type"
            value={filters.jobType}
            options={JOB_TYPES}
            onChange={(jobType) => change({ jobType })}
          />
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              className="size-5"
              checked={filters.paid}
              onChange={(e) => change({ paid: e.target.checked })}
            />
            Shows a salary
          </label>
          <p className="basis-full text-[13px] text-faint">
            These are read from each posting’s own words. A job that does not
            say is left out when you pick one.
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {saved.map((s) => (
          <span
            key={s.name}
            className="inline-flex items-center rounded-full border border-border-strong"
          >
            <button
              type="button"
              onClick={() => {
                setFilters(s.filters)
                setPage(1)
              }}
              className="min-h-9 pr-1 pl-3 text-[13px] font-semibold text-ink"
            >
              {s.name}
            </button>
            <button
              type="button"
              aria-label={`Remove saved search ${s.name}`}
              onClick={() => forget(s.name)}
              className="min-h-9 pr-3 pl-1 text-[13px] text-faint hover:text-ink"
            >
              ×
            </button>
          </span>
        ))}
        {naming ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              keep()
            }}
            className="inline-flex items-center gap-2"
          >
            <input
              autoFocus
              value={name}
              maxLength={40}
              aria-label="Name for this search"
              placeholder="Name, e.g. Nairobi fintech"
              onChange={(e) => setName(e.target.value)}
              className={`${FIELD} min-h-9`}
            />
            <button
              type="submit"
              className="min-h-9 rounded-full bg-accent-strong px-4 text-[13px] font-bold text-on-fill"
            >
              Save
            </button>
          </form>
        ) : active ? (
          <button
            type="button"
            onClick={() => setNaming(true)}
            className="min-h-9 rounded-full border border-border-strong px-3 text-[13px] font-semibold text-ink hover:bg-surface-sunken"
          >
            Save this search
          </button>
        ) : null}
      </div>

      <p
        role="status"
        aria-live="polite"
        className="text-sm text-muted empty:hidden"
      >
        {matches.length === 0
          ? // An empty list would read as "no jobs" while the search is looking.
            searching
            ? null
            : emptyNote
          : view.total === 0
            ? 'No jobs match. Try fewer words or clear the filters.'
            : `Showing ${view.from}–${view.to} of ${view.total}${
                active ? ` (${matches.length} in all)` : ''
              }`}
      </p>

      {picks.length > 0 && view.page === 1 ? (
        <section aria-labelledby="top-picks" className="flex flex-col gap-2">
          <h3
            id="top-picks"
            className="font-display text-base font-bold text-ink"
          >
            Top picks: best fits near you
          </h3>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4">
            {picks.map((m) => (
              <MatchCard
                key={m.id}
                match={m}
                busy={busy}
                decide={decide}
                country={country}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {view.total > 0 || searching ? (
        <div
          ref={scroller}
          role="region"
          aria-label="Jobs for you"
          className="scroll-mt-4"
        >
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4">
            {searching && <SearchingCards />}
            {view.items.map((m, i) => (
              <MatchCard
                key={m.id}
                match={m}
                busy={busy}
                decide={decide}
                first={view.page === 1 && i === 0}
                country={country}
              />
            ))}
          </ul>
        </div>
      ) : null}

      <SiteLinks words={filters.query} />

      {view.pages > 1 ? (
        <nav
          aria-label="Pages of jobs"
          className="-mt-1 flex items-center justify-center gap-1"
        >
          <IconButton
            small
            tone="ghost"
            icon="chevron-left"
            label="Previous page"
            disabled={view.page === 1}
            onClick={() => setPage(view.page - 1)}
          />
          <span className="text-[13px] text-muted">
            Page {view.page} of {view.pages}
          </span>
          <IconButton
            small
            tone="ghost"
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
