import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY_SM, Problem } from '#/components/cv/parts'
import { IconButton } from '#/components/ui/icon-button'
import { useErrorToast } from '#/lib/notifications'
import { useGuest } from '#/lib/useMe'
import { NeedsAccount } from '#/components/GuestBanner'
import {
  browseJobs,
  decideMatch,
  getDiscovery,
  listMatches,
  runDiscovery,
} from '#/lib/discovery-api'
import type { Match, MatchState } from '#/lib/discovery-api'
import {
  NO_FILTERS,
  discoveryCopy,
  filterMatches,
  filtersActive,
  runNote,
  runSummary,
  sortMatches,
  sourcesIn,
} from '#/lib/discovery-view'
import type { Filters } from '#/lib/discovery-view'
import { AllJobs } from './all-jobs'
import { VIEWS, browseQuery, emptyState, viewLabel } from '#/lib/discovery-tabs'
import type { View } from '#/lib/discovery-tabs'
import { JobFilters } from './job-filters'
import { MatchRowsLoading } from './match-list'
import { MatchesGrid, SiteLinks } from './matches-grid'
import { SearchSettings } from './search-settings'

/** The daily search on the Today page: run it, set it up, and choose from what it found. */
export function TodayMatches() {
  const guest = useGuest()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [view, setView] = useState<View>('foryou')
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [allPage, setAllPage] = useState(1)
  const [others, setOthers] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [busy, setBusy] = useState(false)
  const [deciding, setDeciding] = useState(false)
  const [notice, setNotice] = useState('')
  // The last job skipped, so the notice can offer to put it back for a few seconds.
  const [undoable, setUndoable] = useState<Match | null>(null)
  useEffect(() => {
    if (undoable === null) return
    const timer = setTimeout(() => setUndoable(null), 8000)
    return () => clearTimeout(timer)
  }, [undoable])
  const toastError = useErrorToast()
  const change = useCallback((next: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...next }))
    setAllPage(1)
  }, [])

  const overview = useQuery({
    queryKey: ['discovery'],
    enabled: guest === false,
    queryFn: async () => {
      const result = await getDiscovery()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
    // Poll while a search is running, so its results appear without a reload.
    refetchInterval: (q) => (q.state.data?.running ? 4000 : false),
  })
  // Every list is loaded, so each tab can say how many jobs match the search.
  const lists = useQuery({
    queryKey: ['discovery-matches', 'every'],
    enabled: guest === false,
    queryFn: async () => {
      const LISTED: MatchState[] = ['new', 'kept', 'skipped', 'filtered']
      const results = await Promise.all(LISTED.map((s) => listMatches(s)))
      const out: Partial<Record<MatchState, Match[]>> = {}
      results.forEach((r, i) => {
        if (!r.ok) throw new Error(r.code)
        out[LISTED[i]] = r.data
      })
      return out
    },
    retry: false,
  })
  const asked = browseQuery(filters, allPage, others)
  const browse = useQuery({
    queryKey: ['discovery-browse', asked],
    enabled: guest === false,
    queryFn: async () => {
      const result = await browseJobs(asked)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
    placeholderData: (previous) => previous,
  })

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['discovery'] }),
      queryClient.invalidateQueries({ queryKey: ['discovery-matches'] }),
      queryClient.invalidateQueries({ queryKey: ['discovery-browse'] }),
    ])

  async function run() {
    setBusy(true)
    setNotice('')
    const result = await runDiscovery()
    if (!result.ok) {
      setBusy(false)
      if (result.code === 'unauthorized') void navigate({ to: '/sign-in' })
      toastError(discoveryCopy(result.code).body)
      return
    }
    setView('foryou')
    // Stay in the searching state until the new list is here.
    await refresh()
    setBusy(false)
    setNotice('')
  }

  async function decide(match: Match, state: 'new' | 'kept' | 'skipped') {
    setDeciding(true)
    const result = await decideMatch(match.id, state)
    setDeciding(false)
    if (!result.ok) {
      toastError(discoveryCopy(result.code).body)
      await refresh()
      return
    }
    setUndoable(state === 'skipped' ? match : null)
    setNotice(
      state === 'kept'
        ? `We are getting ${match.title} ready for you. We will tell you when it is done.`
        : state === 'skipped'
          ? `Hid ${match.title}.`
          : `Put back ${match.title}.`,
    )
    await Promise.all([
      refresh(),
      queryClient.invalidateQueries({ queryKey: ['jobs'] }),
    ])
  }

  const data = overview.data
  const running = busy || data?.running === true
  const active = filtersActive(filters)
  const loaded = lists.data
  const shown = useMemo(() => {
    const pick = (rows: readonly Match[] | undefined) =>
      sortMatches(filterMatches(rows ?? [], filters), filters.sort)
    return {
      foryou: pick(loaded?.new),
      kept: pick(loaded?.kept),
      hidden: pick([...(loaded?.skipped ?? []), ...(loaded?.filtered ?? [])]),
    }
  }, [loaded, filters])
  const sources = useMemo(
    () =>
      sourcesIn([
        ...(loaded?.new ?? []),
        ...(loaded?.kept ?? []),
        ...(loaded?.filtered ?? []),
        ...(browse.data?.items ?? []),
      ]),
    [loaded, browse.data],
  )
  const counts: Record<View, number | undefined> = {
    foryou: loaded ? shown.foryou.length : undefined,
    all: browse.data?.total,
    kept: loaded ? shown.kept.length : undefined,
    hidden: loaded ? shown.hidden.length : undefined,
  }
  const resetKey = JSON.stringify(filters)

  // A search this page did not start (the daily one) ends without telling the list.
  const serverRunning = data?.running === true
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && !serverRunning) {
      void queryClient.invalidateQueries({ queryKey: ['discovery-matches'] })
      void queryClient.invalidateQueries({ queryKey: ['discovery-browse'] })
    }
    wasRunning.current = serverRunning
  }, [serverRunning, queryClient])

  if (guest === true) {
    return (
      <div className="mt-8">
        <NeedsAccount title="Jobs found for you, every day">
          A free account searches job sites for you each day and lists the jobs
          that fit what you are looking for. As a guest you can paste a job
          above and see how well you fit it.
        </NeedsAccount>
      </div>
    )
  }

  const pending = view === 'all' ? browse.isPending : lists.isPending
  const failed = view === 'all' ? browse.isError : lists.isError
  const count = counts[view]
  const empty = !pending && !failed && count === 0
  const note = emptyState(view, counts, active, filters.query.trim())

  return (
    <section
      aria-labelledby="matches-heading"
      className="mt-6 flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2
            id="matches-heading"
            className="font-display text-xl font-bold tracking-tight text-ink"
          >
            Jobs for you
          </h2>
          <p className="text-sm text-muted">
            {data?.lastRun
              ? runSummary(data.lastRun)
              : 'Run the search to see jobs that fit your profile.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className={BTN_PRIMARY_SM}
            disabled={running}
            onClick={() => void run()}
          >
            {running ? 'Searching…' : 'Search now'}
          </button>
          <IconButton
            small
            icon="sliders"
            label="What you are looking for"
            expanded={showSettings}
            onClick={() => setShowSettings((v) => !v)}
          />
        </div>
      </div>

      {showSettings && data && (
        <SearchSettings
          settings={data.settings}
          serpapi={data.serpapi}
          closeTitles={data.closeTitles}
          onSaved={() => void refresh()}
        />
      )}

      <div className="sticky top-0 z-30 -mx-4 flex flex-col gap-3 bg-bg px-4 pt-2 md:-top-8 md:-mx-8 md:px-8">
        <JobFilters filters={filters} onChange={change} sources={sources} />
        <div
          role="tablist"
          aria-label="Which jobs"
          className="-mx-1 flex gap-1 overflow-x-auto border-b border-border px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {VIEWS.map((option) => {
            const on = view === option.value
            const n = counts[option.value]
            return (
              <button
                key={option.value}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setView(option.value)}
                className={`relative inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-[13px] font-semibold sm:gap-2 sm:px-3 sm:text-sm whitespace-nowrap transition-colors ${
                  on ? 'text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                {option.label}
                {n !== undefined ? (
                  <span
                    className={`min-w-6 rounded-full px-1.5 py-px text-center text-xs font-bold tabular-nums ${
                      on ? 'bg-ink text-on-fill' : 'bg-surface-muted text-muted'
                    }`}
                  >
                    {n}
                  </span>
                ) : null}
                {on ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-ink"
                  />
                ) : null}
              </button>
            )
          })}
        </div>
      </div>

      <div
        role="status"
        aria-live="polite"
        className="text-sm text-muted empty:hidden"
      >
        {notice}
        {undoable && notice ? (
          <>
            {' '}
            <button
              type="button"
              disabled={deciding}
              onClick={() => {
                const back = undoable
                setUndoable(null)
                void decide(back, 'new')
              }}
              className="font-bold text-accent-soft-ink underline"
            >
              Undo
            </button>
          </>
        ) : null}
      </div>
      {data?.lastRun && runNote(data.lastRun) !== null && (
        <p className="rounded-xl bg-neutral-bg px-4 py-3 text-[13px] text-neutral-ink">
          {runNote(data.lastRun)}
        </p>
      )}
      {running && (
        <p
          role="status"
          className="flex items-center gap-3 rounded-2xl border border-dashed border-border-strong bg-surface px-4 py-3 text-sm font-semibold text-ink"
        >
          <span
            aria-hidden="true"
            className="size-5 animate-spin rounded-full border-2 border-border-strong border-t-ink motion-reduce:animate-none"
          />
          Searching job sites. This can take a minute.
        </p>
      )}

      {pending && <MatchRowsLoading />}
      {failed && (
        <Problem
          title="We could not load the list"
          body="Your jobs are safe. Try again in a moment."
        >
          <button
            type="button"
            className={BTN}
            onClick={() =>
              void (view === 'all' ? browse.refetch() : lists.refetch())
            }
          >
            Try again
          </button>
        </Problem>
      )}

      {empty && !(view === 'all' && (browse.data?.others ?? 0) > 0) ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-surface px-5 py-6">
          <div>
            <p className="font-display text-base font-bold text-ink">
              {note.title}
            </p>
            <p className="mt-1 text-sm text-muted">{note.body}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {note.jump.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-bold text-on-fill"
              >
                See {counts[v]} in {viewLabel(v)}
              </button>
            ))}
            {active ? (
              <button
                type="button"
                onClick={() => change({ ...NO_FILTERS, sort: filters.sort })}
                className="inline-flex min-h-10 items-center rounded-full border border-border-strong px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                Clear search and filters
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {view === 'all' && browse.data && (
        <AllJobs
          data={browse.data}
          busy={deciding}
          decide={decide}
          country={data?.country ?? ''}
          others={others}
          onOthers={(next) => {
            setOthers(next)
            setAllPage(1)
          }}
          onPage={setAllPage}
        />
      )}
      {view !== 'all' && loaded && (count ?? 0) > 0 && (
        <MatchesGrid
          matches={shown[view]}
          busy={deciding}
          decide={decide}
          country={data?.country ?? ''}
          layout={view === 'foryou' ? 'list' : 'grid'}
          grouped={filters.sort === 'foryou' && !active}
          resetKey={resetKey}
        />
      )}

      <SiteLinks words={filters.query} />
    </section>
  )
}
