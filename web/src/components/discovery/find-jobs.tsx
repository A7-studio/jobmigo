import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { BTN, Problem } from '#/components/cv/parts'
import { AddJob } from '#/components/jobs/add-job'
import {
  browseJobs,
  decideMatch,
  getDiscovery,
  listMatches,
  runDiscovery,
} from '#/lib/discovery-api'
import type { Match } from '#/lib/discovery-api'
import { discoveryCopy, placeText, siteSearches } from '#/lib/discovery-view'
import { asLink, wantedPlaces, wantedRoles } from '#/lib/find'
import { plain } from '#/lib/job-card'
import { startPreparation } from '#/lib/prepare-api'
import type { Undo } from '#/lib/put-back'
import { needsSetup } from '#/lib/setup-view'
import { listTracks } from '#/lib/tracks-api'
import { value } from '#/lib/use-today'
import { BIG, Said } from './ask'
import { JobCard } from './job-card'
import { MatchAsk } from './match-ask'
import { SetupCard } from './setup-card'
import { WantsDialog } from './wants-dialog'

const PAGE = 20

/** What was typed, once the typing has paused. */
function useSettled(text: string): string {
  const [settled, setSettled] = useState(text)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(text), 300)
    return () => window.clearTimeout(timer)
  }, [text])
  return settled
}

/** One box for words or a link, one line saying what is shown, and one list. */
export function FindJobs({ look }: { look?: string }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const [typed, setTyped] = useState('')
  const [link, setLink] = useState<string | null>(null)
  const [wanting, setWanting] = useState(false)
  const [hiddenOpen, setHiddenOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [searching, setSearching] = useState(false)
  const [notice, setNotice] = useState('')
  const [undo, setUndo] = useState<Undo>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  const pasted = asLink(typed)
  const words = useSettled(pasted ? '' : typed.trim().slice(0, 120))

  const tracks = useQuery({
    queryKey: ['tracks'],
    queryFn: () => value(listTracks()),
    retry: false,
  })
  const overview = useQuery({
    queryKey: ['discovery'],
    queryFn: () => value(getDiscovery()),
    retry: false,
    // While a search runs, look again, so its jobs appear without a reload.
    refetchInterval: (q) => (q.state.data?.running ? 4000 : false),
  })
  const found = useInfiniteQuery({
    queryKey: ['discovery-browse', words],
    queryFn: ({ pageParam }) =>
      value(
        browseJobs({
          q: words || undefined,
          // Words are looked for in every job; without any, only jobs in your roles.
          others: words !== '' || undefined,
          page: pageParam,
          size: PAGE,
        }),
      ),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.page < last.pages ? last.page + 1 : undefined,
    placeholderData: keepPreviousData,
    retry: false,
  })
  const hidden = useQuery({
    queryKey: ['discovery-matches', 'hidden'],
    enabled: hiddenOpen,
    queryFn: async () =>
      (
        await Promise.all([
          value(listMatches('skipped')),
          value(listMatches('filtered')),
        ])
      ).flat(),
    retry: false,
  })

  const running = searching || overview.data?.running === true
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && !running) {
      void client.invalidateQueries({ queryKey: ['discovery-matches'] })
      void client.invalidateQueries({ queryKey: ['discovery-browse'] })
    }
    wasRunning.current = running
  }, [running, client])

  // A job could move to another page while the list is read, so each is shown once.
  const jobs = [
    ...new Map(
      (found.data?.pages ?? []).flatMap((p) => p.items).map((m) => [m.id, m]),
    ).values(),
  ]
  const hiddenJobs = hidden.data ?? []
  const looked = look
    ? [...jobs, ...hiddenJobs].find((m) => m.id === look)
    : undefined
  const lookedId = looked?.id
  useEffect(() => {
    if (lookedId) heading.current?.focus()
  }, [lookedId])

  const country = overview.data?.country ?? ''
  const mine = (tracks.data ?? []).filter(
    (t) => t.preferences.targetRoles.length > 0,
  )

  const refresh = () =>
    Promise.all(
      [
        'discovery',
        'discovery-browse',
        'discovery-matches',
        'jobs',
        'preparations',
      ].map((name) => client.invalidateQueries({ queryKey: [name] })),
    )

  /** The server answers when the whole search is done, so nothing waits for it. */
  async function search() {
    setSearching(true)
    const result = await runDiscovery()
    await refresh()
    setSearching(false)
    // One already running does the same work.
    if (!result.ok && result.code !== 'already_running')
      setProblem(discoveryCopy(result.code).body)
  }

  async function answer(
    save: () => Promise<{ ok: true } | { ok: false; code: string }>,
    said: string,
    back: Undo = null,
  ) {
    setBusy(true)
    setProblem(null)
    const result = await save()
    setNotice(result.ok ? said : '')
    setUndo(result.ok ? back : null)
    setProblem(result.ok ? null : discoveryCopy(result.code).body)
    // Back to the list, unless it was not saved: then it can be tried again.
    if (result.ok && look) await navigate({ to: '/find', replace: true })
    await refresh()
    setBusy(false)
  }

  /** What was said about the last job does not follow into the next one. */
  const hush = () => {
    setNotice('')
    setUndo(null)
    setProblem(null)
  }

  const said = (
    <>
      <Said
        notice={notice}
        busy={busy}
        onUndo={
          undo
            ? () =>
                void answer(
                  async () =>
                    (await undo.back())
                      ? { ok: true }
                      : { ok: false, code: 'unexpected' },
                  undo.text,
                )
            : null
        }
      />
      {problem ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          {problem}
        </p>
      ) : null}
    </>
  )

  if (looked) {
    const open = looked.state === 'new' || looked.state === 'listed'
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-4">
        <Link
          to="/find"
          className="inline-flex min-h-11 items-center self-start text-sm font-bold text-accent-soft-ink underline"
        >
          Back to all jobs
        </Link>
        {said}
        <MatchAsk
          match={looked}
          country={country}
          busy={busy}
          heading={heading}
          onYes={() =>
            void answer(
              () => decideMatch(looked.id, 'kept'),
              'Writing your CV. It will be on Today.',
            )
          }
          onNo={
            open
              ? () =>
                  void answer(
                    () => decideMatch(looked.id, 'skipped'),
                    'Hidden.',
                    {
                      text: 'Put back.',
                      back: async () =>
                        (await decideMatch(looked.id, 'new')).ok,
                    },
                  )
              : null
          }
        />
      </div>
    )
  }

  const hiddenCount = overview.data
    ? overview.data.counts.skipped + overview.data.counts.filtered
    : 0

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <h1 className="font-display text-[28px] leading-tight font-bold text-ink">
        Find jobs
      </h1>
      {said}
      {tracks.data && needsSetup(tracks.data) ? (
        <SetupCard
          onDone={() => setNotice('All set. We are searching for your jobs.')}
        />
      ) : link !== null ? (
        <AddJob
          link={link}
          onUnauthorized={() => void navigate({ to: '/sign-in' })}
          onClose={() => setLink(null)}
          onSaved={(job) =>
            void (async () => {
              const started = await startPreparation(job.id)
              if (!started.ok) {
                // The job's own page says what stopped it and what to do.
                void navigate({
                  to: '/jobs/$jobId',
                  params: { jobId: job.id },
                })
                return
              }
              setLink(null)
              setTyped('')
              setUndo(null)
              setNotice('Writing your CV. It will be on Today.')
              await refresh()
            })()
          }
        />
      ) : (
        <>
          <form
            role="search"
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (pasted) setLink(pasted)
            }}
          >
            <input
              type="search"
              aria-label="Search, or paste a job link"
              placeholder="Search, or paste a job link"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              className="min-h-13 w-full rounded-xl border border-border bg-surface px-4 text-base text-ink"
            />
            {pasted ? (
              <button type="submit" className={BIG}>
                Check this job
              </button>
            ) : null}
          </form>
          {pasted ? null : (
            <>
              {mine.length > 0 ? (
                <p className="text-sm text-muted">
                  {words
                    ? `Looking for “${words}” in all the jobs open to you.`
                    : `Showing ${wantedRoles(mine)} jobs: ${wantedPlaces(mine, country)}.`}{' '}
                  <button
                    type="button"
                    className="-my-2 py-2 font-bold text-accent-soft-ink underline"
                    onClick={() => setWanting(true)}
                  >
                    Change
                  </button>
                </p>
              ) : null}
              {running ? (
                <p role="status" className="text-sm font-bold text-ink">
                  Searching for your jobs. This can take a minute.
                </p>
              ) : null}
              {found.isPending ? (
                <div
                  role="status"
                  aria-label="Loading jobs"
                  className="grid animate-pulse gap-4 xl:grid-cols-2"
                >
                  <div className="h-56 rounded-2xl bg-surface-sunken" />
                  <div className="h-56 rounded-2xl bg-surface-sunken" />
                </div>
              ) : found.isError ? (
                <Problem
                  title="We could not load the jobs"
                  body="Your jobs are safe. Try again in a moment."
                >
                  <button
                    type="button"
                    className={BTN}
                    onClick={() => void found.refetch()}
                  >
                    Try again
                  </button>
                </Problem>
              ) : jobs.length > 0 ? (
                <ul className="grid gap-4 xl:grid-cols-2">
                  {jobs.map((m) => (
                    <li key={m.id} className="min-w-0">
                      <JobCard match={m} country={country} onOpen={hush} />
                    </li>
                  ))}
                </ul>
              ) : words ? (
                <NothingFound words={words} />
              ) : running ? null : (
                <>
                  <p className="text-ink">
                    No new jobs right now. We look again every day.
                  </p>
                  <button
                    type="button"
                    className={BIG}
                    onClick={() => void search()}
                  >
                    Search now
                  </button>
                </>
              )}
              {found.hasNextPage ? (
                <button
                  type="button"
                  className={`${BTN} self-center`}
                  disabled={found.isFetchingNextPage}
                  onClick={() => void found.fetchNextPage()}
                >
                  {found.isFetchingNextPage ? 'Loading…' : 'Show more'}
                </button>
              ) : null}
              {hiddenCount > 0 && !words ? (
                <details
                  open={hiddenOpen}
                  onToggle={(event) => setHiddenOpen(event.currentTarget.open)}
                >
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-muted">
                    Hidden jobs ({hiddenCount})
                  </summary>
                  <Rows
                    jobs={hiddenJobs}
                    country={country}
                    onOpen={hush}
                    say={(m) => m.filterReason ?? 'You said no'}
                  />
                </details>
              ) : null}
            </>
          )}
        </>
      )}
      {wanting && tracks.data ? (
        <WantsDialog
          tracks={mine}
          overview={overview.data}
          onSaved={() => {
            setUndo(null)
            setNotice('Saved.')
            void search()
          }}
          onClose={() => setWanting(false)}
        />
      ) : null}
    </div>
  )
}

/** Jobs that were hidden, one short line each, with the reason. */
function Rows({
  jobs,
  country,
  say,
  onOpen,
}: {
  jobs: readonly Match[]
  country: string
  say: (match: Match) => string
  onOpen: () => void
}) {
  return (
    <ul>
      {jobs.map((m) => (
        <li key={m.id} className="border-b border-border">
          <Link
            to="/find"
            search={{ job: m.id }}
            onClick={onOpen}
            className="flex min-h-16 w-full items-center justify-between gap-4 py-2 hover:bg-surface-muted"
          >
            <span className="min-w-0 break-words">
              <span className="block font-bold text-ink">{plain(m.title)}</span>
              <span className="text-sm text-muted">
                {[plain(m.company), plain(placeText(m, country))]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <span className="max-w-[40%] shrink-0 text-right text-sm font-bold text-accent-soft-ink">
              {say(m)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Nothing here: the same words on other sites, opened in the person's own browser. */
function NothingFound({ words }: { words: string }) {
  return (
    <div className="flex flex-col gap-2 text-ink">
      <p>No jobs like that yet. Try one word, or a place.</p>
      <p className="text-sm text-muted">
        Or look on{' '}
        {siteSearches(words).map((site, i) => (
          <span key={site.label}>
            {i > 0 ? ', ' : ''}
            <a
              href={site.href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-accent-soft-ink underline"
            >
              {site.label}
            </a>
          </span>
        ))}
        , then paste the link here.
      </p>
    </div>
  )
}
