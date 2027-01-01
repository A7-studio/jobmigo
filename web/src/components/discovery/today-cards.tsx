import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BTN, Problem } from '#/components/cv/parts'
import { useCelebrations } from '#/lib/celebrations'
import { listCvs } from '#/lib/cv-api'
import { decideMatch, getDiscovery } from '#/lib/discovery-api'
import { trackJob } from '#/lib/jobs-api'
import type { Job } from '#/lib/jobs-api'
import { momentFor } from '#/lib/moments'
import type { Moment } from '#/lib/moments'
import { needsSetup } from '#/lib/setup-view'
import { listTracks } from '#/lib/tracks-api'
import { putBack } from '#/lib/put-back'
import type { Undo } from '#/lib/put-back'
import { arrange, noNews } from '#/lib/today'
import type { TodayCard } from '#/lib/today'
import { NEWS } from '#/lib/tracking-view'
import { useKept, useToday, value } from '#/lib/use-today'
import { useGuest } from '#/lib/useMe'
import { Ask, BIG, BIG_PLAIN, Said } from './ask'
import { JobAsk } from './job-ask'
import { MatchAsk } from './match-ask'
import { NewsCard } from './news-card'
import type { News } from './news-card'

/** What needs the person today, one question at a time, each finished in place. */
export function TodayCards() {
  const client = useQueryClient()
  const guest = useGuest()
  const { celebrate, dismiss } = useCelebrations()
  const { cards, preparing, failed } = useToday()
  const { addDecided } = useKept()
  const overview = useQuery({
    queryKey: ['discovery'],
    enabled: guest === false,
    queryFn: () => value(getDiscovery()),
    retry: false,
    // While a search runs, look again, so its first jobs appear without a reload.
    refetchInterval: (q) => (q.state.data?.running ? 4000 : false),
  })
  const cvs = useQuery({
    queryKey: ['cvs'],
    queryFn: async () => (await value(listCvs())).items,
    retry: false,
  })
  const tracks = useQuery({
    queryKey: ['tracks'],
    queryFn: () => value(listTracks()),
    retry: false,
  })
  const [later, setLater] = useState<readonly string[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [undo, setUndo] = useState<Undo>(null)
  const [problem, setProblem] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)

  const running = overview.data?.running === true
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && !running)
      void client.invalidateQueries({ queryKey: ['discovery-matches'] })
    wasRunning.current = running
  }, [running, client])

  const open = cards ? arrange(cards, later) : []
  const card = open.at(0)
  // A new card is a new question: start at its title, not where the last one ended.
  const key = card?.key
  const lastKey = useRef(key)
  useEffect(() => {
    if (lastKey.current !== undefined && lastKey.current !== key) {
      heading.current?.focus({ preventScroll: true })
      heading.current?.scrollIntoView({ block: 'center' })
    }
    lastKey.current = key
  }, [key])

  const refresh = () =>
    Promise.all(
      ['jobs', 'preparations', 'discovery-matches', 'discovery-browse'].map(
        (name) => client.invalidateQueries({ queryKey: [name] }),
      ),
    )

  /** Save one answer, say what happened, and offer to take it back. */
  async function answer(
    save: () => Promise<boolean>,
    said: string | (() => string),
    back: Undo = null,
  ) {
    setBusy(true)
    setProblem(false)
    const ok = await save()
    setNotice(ok ? (typeof said === 'string' ? said : said()) : '')
    setUndo(ok ? back : null)
    setProblem(!ok)
    await refresh()
    setBusy(false)
  }

  /** News for some, silence for the rest: each saved, all undone together. */
  function news(due: Job[], said: Readonly<Record<string, News | undefined>>) {
    let moment: Moment | null = null
    let closed = 0
    void answer(
      async () => {
        const results = await Promise.all(
          due.map(async (job) => {
            const kind = said[job.id]
            const change = kind ? NEWS[kind] : noNews(job)
            const result = await trackJob(job.id, change)
            if (result.ok && kind) moment ??= momentFor(job, result.data, 1)
            if (result.ok && !kind && change.stage === 'closed') closed += 1
            return result.ok
          }),
        )
        if (moment) celebrate(moment)
        return results.every(Boolean)
      },
      () =>
        closed > 0
          ? `We closed ${closed === 1 ? 'one job' : `${closed} jobs`} with no answer for a month.`
          : Object.values(said).some(Boolean)
            ? 'Noted.'
            : 'Noted. We ask again in a week.',
      putBack(due),
    )
  }

  if (failed) {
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
  if (cards === null) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading"
        className="mt-4 h-40 max-w-2xl animate-pulse rounded-2xl bg-surface-sunken"
      />
    )
  }

  const country = overview.data?.country ?? ''

  function putOff(name: string) {
    setNotice('')
    setUndo(null)
    setLater((old) => [...old.filter((k) => k !== name), name])
  }

  function show(c: TodayCard) {
    if (c.kind === 'news') {
      return (
        <NewsCard
          jobs={c.jobs}
          busy={busy}
          heading={heading}
          onDone={(said) => news(c.jobs, said)}
        />
      )
    }
    if (c.kind === 'match') {
      const m = c.match
      const decide = async (
        decision: 'kept' | 'skipped' | 'new',
        by: 1 | -1,
      ) => {
        const { ok } = await decideMatch(m.id, decision)
        if (ok) addDecided(by)
        return ok
      }
      return (
        <MatchAsk
          match={m}
          country={country}
          busy={busy}
          heading={heading}
          onYes={() =>
            void answer(
              () => decide('kept', 1),
              'Writing your CV. We bring it back when it is ready.',
            )
          }
          onNo={() =>
            void answer(() => decide('skipped', 1), 'Hidden.', {
              text: 'Put back.',
              back: () => decide('new', -1),
            })
          }
        />
      )
    }
    return (
      <JobAsk
        card={c}
        busy={busy}
        heading={heading}
        answer={(save, said, back) => void answer(save, said, back)}
        onSent={() => {
          setNotice('Sent. We ask for news in a week.')
          setUndo(putBack([c.job]))
        }}
        onLater={open.length > 1 ? () => putOff(c.key) : null}
      />
    )
  }

  const noCv = cvs.data?.length === 0
  // They added a CV and left before the last question.
  const halfway = tracks.data !== undefined && needsSetup(tracks.data)
  const foot = [
    open.length > 1 ? `${open.length - 1} more after this` : '',
    preparing.length > 0
      ? `Writing the CV for ${preparing.map((p) => p.title).join(', ')}`
      : '',
  ].filter(Boolean)

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <Said
        notice={notice}
        busy={busy}
        onUndo={
          undo
            ? () => {
                dismiss()
                void answer(undo.back, undo.text)
              }
            : null
        }
      />
      {problem ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          That was not saved. Try again.
        </p>
      ) : null}

      {card ? (
        <div key={card.key}>{show(card)}</div>
      ) : noCv ? (
        <Ask question="Add your CV" heading={heading}>
          <p className="text-ink">
            We read it, find jobs that fit, and write a CV for each one.
          </p>
          <Link to="/onboarding" className={BIG}>
            Add my CV
          </Link>
        </Ask>
      ) : halfway ? (
        <Ask question="You are almost there" heading={heading}>
          <p className="text-ink">
            {guest === true
              ? 'Finish your CV, then see how well you fit a job.'
              : 'Finish your CV and say where you can work. Then we look for jobs.'}
          </p>
          <Link to="/onboarding" className={BIG}>
            Carry on
          </Link>
        </Ask>
      ) : (
        <Ask
          question={
            guest === true
              ? 'Found a job you like?'
              : running
                ? 'Searching for your jobs'
                : 'That is all for today'
          }
          heading={heading}
        >
          <p className="text-ink">
            {guest === true
              ? 'Paste its link below to see how well you fit.'
              : running
                ? 'This can take a minute. The best ones will appear here.'
                : 'We look for jobs again every day. You can close this now.'}
          </p>
          {guest === true ? null : (
            <Link to="/find" className={BIG_PLAIN}>
              Find more jobs
            </Link>
          )}
        </Ask>
      )}
      {foot.length > 0 ? (
        <p className="text-center text-sm text-muted">{foot.join(' · ')}</p>
      ) : null}
    </div>
  )
}
