import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BTN, BTN_PRIMARY, Problem } from '#/components/cv/parts'
import { decideMatch, getDiscovery, listMatches } from '#/lib/discovery-api'
import {
  cardReasons,
  fitWords,
  placeText,
  postedNote,
} from '#/lib/discovery-view'
import { listJobs, trackJob } from '#/lib/jobs-api'
import type { Job, TrackingChange } from '#/lib/jobs-api'
import { safeHref } from '#/lib/jobs-view'
import { listPreparations } from '#/lib/prepare-api'
import {
  decidedToday,
  keepDecided,
  needsYouLine,
  todayCards,
} from '#/lib/today'
import type { TodayCard } from '#/lib/today'
import { NEWS, stillWaiting, weekSummary } from '#/lib/tracking-view'

const CARD =
  'flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5'
const LINK = BTN_PRIMARY + ' inline-flex items-center justify-center'

async function data<T>(
  call: Promise<{ ok: true; data: T } | { ok: false; code: string }>,
): Promise<T> {
  const result = await call
  if (!result.ok) throw new Error(result.code)
  return result.data
}

type Undo = { text: string; back: () => Promise<boolean> } | null

/** The decisions waiting for the person, one card at a time. */
export function TodayCards() {
  const client = useQueryClient()
  const jobs = useQuery({
    queryKey: ['jobs', 'today'],
    queryFn: () => data(listJobs('saved')),
    retry: false,
  })
  const preparations = useQuery({
    queryKey: ['preparations'],
    queryFn: () => data(listPreparations()),
    retry: false,
    refetchInterval: (q) =>
      q.state.data?.some((p) => p.status === 'running') ? 5000 : false,
  })
  const matches = useQuery({
    queryKey: ['discovery-matches', 'new'],
    queryFn: () => data(listMatches('new')),
    retry: false,
  })
  const overview = useQuery({
    queryKey: ['discovery'],
    queryFn: () => data(getDiscovery()),
    retry: false,
  })
  // Put off until the rest are answered; forgotten when the page is left.
  const [later, setLater] = useState<readonly string[]>([])
  const [decided, setDecided] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [undo, setUndo] = useState<Undo>(null)
  const [problem, setProblem] = useState(false)
  useEffect(() => {
    setDecided(decidedToday(window.localStorage))
  }, [])

  const refresh = () =>
    Promise.all(
      ['jobs', 'preparations', 'discovery-matches', 'discovery-browse'].map(
        (key) => client.invalidateQueries({ queryKey: [key] }),
      ),
    )

  function count(n: number) {
    setDecided(n)
    keepDecided(window.localStorage, n)
  }

  /** Save one answer, say what happened, and offer to take it back. */
  async function answer(
    save: () => Promise<{ ok: boolean }>,
    said: string,
    back: Undo = null,
  ): Promise<boolean> {
    setBusy(true)
    setProblem(false)
    const result = await save()
    if (result.ok) {
      setNotice(said)
      setUndo(back)
    } else {
      setProblem(true)
    }
    await refresh()
    setBusy(false)
    return result.ok
  }

  function followUp(job: Job, change: TrackingChange, said: string) {
    const before: TrackingChange = {
      stage: job.stage,
      outcome: job.outcome,
      followUpOn: job.followUpOn,
    }
    void answer(() => trackJob(job.id, change), said, {
      text: `Put back ${job.title}.`,
      back: async () => (await trackJob(job.id, before)).ok,
    })
  }

  if (jobs.isError || preparations.isError) {
    return (
      <Problem
        title="We could not load today"
        body="Your jobs are safe. Try again in a moment."
      >
        <button type="button" className={BTN} onClick={() => void refresh()}>
          Try again
        </button>
      </Problem>
    )
  }
  if (
    decided === null ||
    jobs.isPending ||
    preparations.isPending ||
    matches.isPending
  ) {
    return (
      <div aria-busy="true" aria-label="Loading" className="animate-pulse">
        <div className="h-40 rounded-2xl bg-surface-sunken" />
      </div>
    )
  }

  const all = todayCards({
    jobs: jobs.data,
    preparations: preparations.data,
    matches: matches.data ?? [],
    decided,
  })
  const open = [
    ...all.filter((c) => !later.includes(c.key)),
    ...all.filter((c) => later.includes(c.key)),
  ]
  const card = open.at(0)
  const preparing = preparations.data.filter((p) => p.status === 'running')
  const found = matches.data?.length ?? 0
  const week = weekSummary(jobs.data)
  const country = overview.data?.country ?? ''

  const putOff = (key: string) =>
    setLater((old) => [...old.filter((k) => k !== key), key])

  function show(c: TodayCard) {
    if (c.kind === 'match') {
      const m = c.match
      const href = safeHref(m.url)
      return (
        <>
          <p className="text-xs font-bold text-muted">
            New job for you · {fitWords(m.score)}
          </p>
          <div>
            <h2 className="break-words font-display text-xl font-bold text-ink">
              {m.title}
            </h2>
            <p className="break-words text-sm text-muted">
              {[m.company, placeText(m, country), postedNote(m.postedAt)]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <ul className="list-disc pl-5 text-sm text-ink">
            {cardReasons(m).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy}
            onClick={() =>
              void answer(
                () => decideMatch(m.id, 'kept'),
                `We are getting ${m.title} ready. We will tell you when it is done.`,
              ).then((ok) => ok && count(decided! + 1))
            }
          >
            Get my CV ready
          </button>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              className={BTN}
              disabled={busy}
              onClick={() =>
                void answer(
                  () => decideMatch(m.id, 'skipped'),
                  `Hid ${m.title}.`,
                  {
                    text: `Put back ${m.title}.`,
                    back: async () => {
                      const result = await decideMatch(m.id, 'new')
                      if (result.ok) count(decided!)
                      return result.ok
                    },
                  },
                ).then((ok) => ok && count(decided! + 1))
              }
            >
              Not for me
            </button>
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-bold text-accent-soft-ink underline"
              >
                Read the posting
              </a>
            ) : null}
          </div>
        </>
      )
    }
    const { job } = c
    return (
      <>
        <p className="text-xs font-bold text-muted">
          {c.kind === 'followUp'
            ? c.note
            : c.kind === 'ready'
              ? 'Ready for you'
              : 'Your decision'}
        </p>
        <div>
          <h2 className="break-words font-display text-xl font-bold text-ink">
            {job.title}
          </h2>
          <p className="break-words text-sm text-muted">{job.company}</p>
        </div>
        {c.kind === 'followUp' ? (
          <>
            <p className="text-sm text-ink">Have you heard from them?</p>
            <button
              type="button"
              className={BTN_PRIMARY}
              disabled={busy}
              onClick={() =>
                followUp(job, stillWaiting(), 'We will ask again in a week.')
              }
            >
              Nothing yet
            </button>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={BTN}
                disabled={busy}
                onClick={() =>
                  followUp(job, NEWS.interview, 'An interview. Well done.')
                }
              >
                Interview
              </button>
              <button
                type="button"
                className={BTN}
                disabled={busy}
                onClick={() =>
                  followUp(job, NEWS.rejected, 'Noted. On to the next one.')
                }
              >
                Rejected
              </button>
              <Link
                to="/jobs/$jobId"
                params={{ jobId: job.id }}
                className={BTN + ' inline-flex items-center'}
              >
                Write a follow-up
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-ink">
              {c.kind === 'ready'
                ? 'Your CV is written. Read it, then apply.'
                : 'This one is a stretch. See why, then choose whether to write a CV.'}
            </p>
            <Link to="/jobs/$jobId" params={{ jobId: job.id }} className={LINK}>
              {c.kind === 'ready' ? 'Check it and apply' : 'See why'}
            </Link>
            {open.length > 1 ? (
              <button
                type="button"
                className={BTN + ' self-start'}
                onClick={() => putOff(c.key)}
              >
                Later
              </button>
            ) : null}
          </>
        )}
      </>
    )
  }

  return (
    <div className="mt-2 flex max-w-xl flex-col gap-3">
      <p className="text-sm text-muted">
        {needsYouLine(open.length)}
        {week ? ` ${week}` : ''}
      </p>
      <div role="status" className="text-sm text-muted empty:hidden">
        {notice}
        {undo ? (
          <>
            {' '}
            <button
              type="button"
              disabled={busy}
              className="font-bold text-accent-soft-ink underline"
              onClick={() => {
                const { back, text } = undo
                setUndo(null)
                void answer(async () => ({ ok: await back() }), text)
              }}
            >
              Undo
            </button>
          </>
        ) : null}
      </div>
      {problem ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          That was not saved. Try again.
        </p>
      ) : null}

      {card ? (
        <section aria-label="Next for you" className={CARD}>
          {show(card)}
        </section>
      ) : (
        <section aria-label="Next for you" className={CARD}>
          <h2 className="font-display text-xl font-bold text-ink">
            You are done for today
          </h2>
          <p className="text-sm text-muted">
            We search again every day. Anything that needs you will be here.
          </p>
        </section>
      )}

      {preparing.length > 0 ? (
        <p role="status" className="text-sm font-bold text-ink">
          Getting {preparing.map((p) => p.title).join(', ')} ready…
        </p>
      ) : null}

      <Link to="/find" className={BTN + ' inline-flex items-center self-start'}>
        {found > 0 ? `See all ${found} new jobs` : 'Find jobs'}
      </Link>
    </div>
  )
}
