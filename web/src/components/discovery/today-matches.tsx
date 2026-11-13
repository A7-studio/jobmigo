import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY, Problem } from '#/components/cv/parts'
import { IconButton } from '#/components/ui/icon-button'
import {
  decideMatch,
  getDiscovery,
  listMatches,
  runDiscovery,
} from '#/lib/discovery-api'
import type { Match, MatchState } from '#/lib/discovery-api'
import { discoveryCopy, groupByDay, runSummary } from '#/lib/discovery-view'
import { MatchCard } from './match-card'
import { SearchSettings } from './search-settings'

const FIRST_SHOWN = 10
const MORE_SHOWN = 20

const VIEWS: { value: MatchState; label: string }[] = [
  { value: 'new', label: 'To decide' },
  { value: 'filtered', label: 'Filtered out' },
  { value: 'skipped', label: 'Skipped' },
  { value: 'kept', label: 'Kept' },
]

/** The daily search on the Today page: run it, set it up, and choose from what it found. */
export function TodayMatches() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [view, setView] = useState<MatchState>('new')
  const [showSettings, setShowSettings] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [failure, setFailure] = useState<string | null>(null)

  const overview = useQuery({
    queryKey: ['discovery'],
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
    queryFn: async () => {
      const result = await listMatches(view)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
  })

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['discovery'] }),
      queryClient.invalidateQueries({ queryKey: ['discovery-matches'] }),
    ])

  async function run() {
    setBusy(true)
    setFailure(null)
    setNotice('Searching. This can take a minute.')
    const result = await runDiscovery()
    setBusy(false)
    if (!result.ok) {
      if (result.code === 'unauthorized') void navigate({ to: '/sign-in' })
      setNotice('')
      setFailure(discoveryCopy(result.code).body)
      return
    }
    setNotice(runSummary(result.data))
    setView('new')
    await refresh()
  }

  async function decide(match: Match, state: 'new' | 'kept' | 'skipped') {
    setBusy(true)
    setFailure(null)
    const result = await decideMatch(match.id, state)
    setBusy(false)
    if (!result.ok) {
      setFailure(discoveryCopy(result.code).body)
      await refresh()
      return
    }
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
  const groups = groupByDay(matches.data ?? [])
  const count = (state: MatchState) => data?.counts[state]

  return (
    <section
      aria-labelledby="matches-heading"
      className="mt-8 flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="matches-heading"
            className="font-display text-2xl font-bold tracking-tight text-ink"
          >
            Jobs for you
          </h2>
          <p className="mt-1 text-sm text-muted">
            {data?.lastRun
              ? runSummary(data.lastRun)
              : 'Run the search to see jobs that fit your profile.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={running}
            onClick={() => void run()}
          >
            {running ? 'Searching…' : 'Search now'}
          </button>
          <IconButton
            icon="sliders"
            label="Customise search"
            expanded={showSettings}
            onClick={() => setShowSettings((v) => !v)}
          />
        </div>
      </div>

      <div role="status" aria-live="polite" className="text-sm text-muted">
        {notice}
      </div>
      {failure !== null && <Problem title="That did not work" body={failure} />}
      {data?.lastRun && data.lastRun.problems.length > 0 && (
        <ul className="rounded-xl bg-neutral-bg px-4 py-3 text-[13px] text-neutral-ink">
          {data.lastRun.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      {showSettings && data && (
        <SearchSettings
          settings={data.settings}
          serpapi={data.serpapi}
          onSaved={() => void refresh()}
        />
      )}

      <div
        role="group"
        aria-label="Which jobs"
        className="flex flex-wrap gap-2.5"
      >
        {VIEWS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={view === option.value}
            onClick={() => setView(option.value)}
            className={`inline-flex min-h-10 items-center rounded-full border px-4 text-[13px] font-semibold ${
              view === option.value
                ? 'border-ink bg-ink text-white'
                : 'border-border-strong bg-surface text-muted hover:bg-surface-muted'
            }`}
          >
            {option.label}
            {count(option.value) !== undefined && ` (${count(option.value)})`}
          </button>
        ))}
      </div>

      {matches.isPending && (
        <div
          role="status"
          aria-label="Loading jobs for you"
          className="flex animate-pulse flex-col gap-3"
        >
          <div className="h-28 rounded-2xl bg-surface-sunken" />
          <div className="h-28 rounded-2xl bg-surface-sunken" />
        </div>
      )}
      {matches.isError && (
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
      {matches.data && matches.data.length === 0 && (
        <p className="rounded-2xl border border-border bg-surface p-5 text-sm text-muted">
          {view === 'new'
            ? 'Nothing waiting. Press Search now, or check your tracks have target roles and your profile has confirmed skills.'
            : 'Nothing here.'}
        </p>
      )}
      {groups.today.length > 0 && (
        <List
          title="Found today"
          matches={groups.today}
          busy={running}
          decide={decide}
          first
        />
      )}
      {groups.earlier.length > 0 && (
        <List
          title={groups.today.length > 0 ? 'Earlier' : 'Found earlier'}
          matches={groups.earlier}
          busy={running}
          decide={decide}
          first={groups.today.length === 0}
        />
      )}
    </section>
  )
}

function List({
  title,
  matches,
  busy,
  decide,
  first,
}: {
  title: string
  matches: Match[]
  busy: boolean
  first: boolean
  decide: (m: Match, s: 'new' | 'kept' | 'skipped') => Promise<void>
}) {
  // The best ones first: a long list is where decisions go to die.
  const [shown, setShown] = useState(FIRST_SHOWN)
  const visible = matches.slice(0, shown)
  const hidden = matches.length - visible.length
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-bold uppercase tracking-wide text-faint">
        {title} ({matches.length})
      </h3>
      <ul className="flex flex-col gap-3">
        {visible.map((m, i) => (
          <MatchCard
            key={m.id}
            match={m}
            busy={busy}
            decide={decide}
            first={first && i === 0}
          />
        ))}
      </ul>
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => setShown((n) => n + MORE_SHOWN)}
          className="inline-flex min-h-11 items-center self-start px-2 text-sm font-bold text-accent-soft-ink underline"
        >
          Show {Math.min(hidden, MORE_SHOWN)} more
          <span className="sr-only">
            {' '}
            of {hidden} left in {title}
          </span>
        </button>
      ) : null}
    </div>
  )
}
