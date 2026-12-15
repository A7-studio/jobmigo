import { useEffect, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY_SM, Problem } from '#/components/cv/parts'
import { IconButton } from '#/components/ui/icon-button'
import { useErrorToast } from '#/lib/notifications'
import { useGuest } from '#/lib/useMe'
import { NeedsAccount } from '#/components/GuestBanner'
import {
  decideMatch,
  getDiscovery,
  listMatches,
  runDiscovery,
} from '#/lib/discovery-api'
import type { Match, MatchState } from '#/lib/discovery-api'
import { discoveryCopy, runNote, runSummary } from '#/lib/discovery-view'
import { AllJobs } from './all-jobs'
import { MatchesGrid } from './matches-grid'
import { SearchSettings } from './search-settings'

type View = MatchState | 'all'

const VIEWS: { value: View; label: string }[] = [
  { value: 'new', label: 'To decide' },
  { value: 'all', label: 'All jobs' },
  { value: 'filtered', label: 'Filtered out' },
  { value: 'skipped', label: 'Skipped' },
  { value: 'kept', label: 'Kept' },
]

/** The daily search on the Today page: run it, set it up, and choose from what it found. */
export function TodayMatches() {
  const guest = useGuest()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [view, setView] = useState<View>('new')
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
  const matches = useQuery({
    queryKey: ['discovery-matches', view],
    enabled: guest === false && view !== 'all',
    queryFn: async () => {
      const result = await listMatches(view === 'all' ? 'new' : view)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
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
    setView('new')
    // Stay in the searching state until the new list is here.
    await refresh()
    setBusy(false)
    // The heading line already shows the new run's summary; saying it twice is noise.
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
          ? `Removed ${match.title}.`
          : `Put back ${match.title}.`,
    )
    await Promise.all([
      refresh(),
      queryClient.invalidateQueries({ queryKey: ['jobs'] }),
    ])
  }

  const data = overview.data
  const running = busy || data?.running === true
  const count = (state: View) =>
    state === 'all'
      ? data && data.counts.new + data.counts.listed
      : data?.counts[state]

  // A search this page did not start (the daily one) ends without telling the list.
  const serverRunning = data?.running === true
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && !serverRunning) {
      void queryClient.invalidateQueries({ queryKey: ['discovery-matches'] })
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

  return (
    <section
      aria-labelledby="matches-heading"
      className="mt-6 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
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

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label="Which jobs"
          className="flex flex-wrap gap-2"
        >
          {VIEWS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={view === option.value}
              onClick={() => setView(option.value)}
              className={`inline-flex min-h-9 items-center rounded-full border px-3.5 text-[13px] font-semibold ${
                view === option.value
                  ? 'border-ink bg-ink text-on-fill'
                  : 'border-border-strong bg-surface text-muted hover:bg-surface-muted'
              }`}
            >
              {option.label}
              {count(option.value) !== undefined && ` (${count(option.value)})`}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2.5">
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
            label="Customise search"
            expanded={showSettings}
            onClick={() => setShowSettings((v) => !v)}
          />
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

      {showSettings && data && (
        <SearchSettings
          settings={data.settings}
          serpapi={data.serpapi}
          onSaved={() => void refresh()}
        />
      )}

      {view === 'all' && (
        <AllJobs
          busy={deciding}
          decide={decide}
          version={data?.lastRun ? Date.parse(data.lastRun.startedAt) : 0}
          country={data?.country ?? ''}
        />
      )}
      {view !== 'all' && matches.isPending && (
        <div
          role="status"
          aria-label="Loading jobs for you"
          className="flex animate-pulse flex-col gap-3 motion-reduce:animate-none"
        >
          <div className="h-28 rounded-2xl bg-surface-sunken" />
          <div className="h-28 rounded-2xl bg-surface-sunken" />
        </div>
      )}
      {view !== 'all' && matches.isError && (
        <Problem
          title="We could not load the list"
          body="Your jobs are safe. Try again in a moment."
        >
          <button
            type="button"
            className={BTN}
            onClick={() => void matches.refetch()}
          >
            Try again
          </button>
        </Problem>
      )}
      {view !== 'all' && matches.data && (
        <MatchesGrid
          matches={matches.data}
          busy={deciding}
          searching={running}
          decide={decide}
          country={data?.country ?? ''}
          layout={view === 'new' ? 'list' : 'grid'}
          emptyNote={
            view === 'new'
              ? 'Nothing waiting. Press Search now, or check that what you are looking for is set up and your profile has confirmed skills.'
              : 'Nothing here.'
          }
        />
      )}
    </section>
  )
}
