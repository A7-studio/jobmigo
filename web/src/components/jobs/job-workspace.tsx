import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN_PRIMARY, Problem } from '#/components/cv/parts'
import { CouldDo } from '#/components/jobs/could-do'
import { FitStep } from '#/components/jobs/fit-step'
import { KitStep } from '#/components/jobs/kit-step'
import { LeftThisMonth } from '#/components/LeftThisMonth'
import { NeedsAccount } from '#/components/GuestBanner'
import { JobPeople } from '#/components/jobs/job-people'
import { PrepareBanner } from '#/components/jobs/prepare-banner'
import { TrackStep } from '#/components/jobs/track-step'
import { bestTrack, readyLine } from '#/lib/fit-view'
import { deleteJob, getJob, setJobKind, setJobStatus } from '#/lib/jobs-api'
import type { JobFull } from '#/lib/jobs-api'
import { jobsCopy, safeHref, sourceHost } from '#/lib/jobs-view'
import { OPPORTUNITY_KINDS, isKind, kindLabel } from '#/lib/opportunity'
import { getPreparation, startPreparation } from '#/lib/prepare-api'
import type { Preparation } from '#/lib/prepare-api'
import { prepareCopy } from '#/lib/prepare-view'
import { listTracks } from '#/lib/tracks-api'
import { getUsage } from '#/lib/usage-api'
import type { Usage } from '#/lib/usage-api'
import { useGuest } from '#/lib/useMe'

class LoadError extends Error {
  readonly code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

/** What is left of one allowance, or null when it is not known. */
function left(usage: Usage | undefined, workflow: string): number | null {
  const item = usage?.items.find((i) => i.workflow === workflow)
  return item ? Math.max(item.limitWhole - item.usedWhole, 0) : null
}

const BACK =
  'inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-ink underline-offset-2 hover:underline'

function Section({
  n,
  title,
  children,
}: {
  n: number
  title: string
  children: ReactNode
}) {
  return (
    <section
      aria-labelledby={`section-${n}`}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 md:p-5"
    >
      <h2
        id={`section-${n}`}
        className="flex items-center gap-3 font-display text-lg font-bold text-ink"
      >
        <span
          aria-hidden="true"
          className="grid size-7 place-items-center rounded-full bg-accent-soft text-sm text-accent-soft-ink"
        >
          {n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  )
}

/**
 * One job as a single guided page: the work being done for you, then your fit, your CV and
 * letter, and applying. Opening a job nobody has looked at starts the work by itself.
 */
export function JobWorkspace({ jobId }: { jobId: string }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const guest = useGuest()
  const autoStarted = useRef(false)
  const lastStatus = useRef<string | null>(null)

  const query = useQuery({
    queryKey: ['job-workspace', jobId],
    queryFn: async () => {
      const result = await getJob(jobId)
      if (!result.ok) throw new LoadError(result.code)
      return result.data
    },
    retry: false,
  })
  const prepared = useQuery({
    queryKey: ['preparation', jobId],
    queryFn: async () => {
      const result = await getPreparation(jobId)
      if (!result.ok) throw new LoadError(result.code)
      return result.data
    },
    retry: false,
    // Look again while the work runs, so the steps tick off and the result appears.
    refetchInterval: (q) => (q.state.data?.status === 'running' ? 2500 : false),
  })
  const start = useMutation({
    mutationFn: async (
      options: { trackId?: string; anyway?: boolean } = {},
    ) => {
      const result = await startPreparation(jobId, options)
      if (!result.ok) throw new LoadError(result.code)
      return result.data
    },
    onSuccess: (data) => {
      client.setQueryData<Preparation | null>(['preparation', jobId], data)
      void client.invalidateQueries({ queryKey: ['preparations'] })
    },
  })
  const [pick, setPick] = useState<string | null>(null)
  const tracks = useQuery({
    queryKey: ['tracks'],
    queryFn: async () => {
      const result = await listTracks()
      if (!result.ok) throw new LoadError(result.code)
      return result.data
    },
    retry: false,
  })
  const usage = useQuery({
    queryKey: ['usage'],
    queryFn: async () => {
      const result = await getUsage()
      if (!result.ok) throw new LoadError(result.code)
      return result.data
    },
    retry: false,
    staleTime: 15_000,
  })
  const skip = useMutation({
    mutationFn: async () => {
      const result = await setJobStatus(jobId, 'dismissed')
      if (!result.ok) throw new LoadError(result.code)
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['jobs'] })
      void navigate({ to: '/jobs' })
    },
  })
  const changeKind = useMutation({
    mutationFn: async (kind: Parameters<typeof setJobKind>[1]) => {
      const result = await setJobKind(jobId, kind)
      if (!result.ok) throw new LoadError(result.code)
      return result.data
    },
    onSuccess: (data) => {
      client.setQueryData(['job-workspace', jobId], data)
      // Results for tracks of another kind are hidden, so they are read again.
      void client.invalidateQueries({ queryKey: ['fit-evaluations', jobId] })
      void client.invalidateQueries({ queryKey: ['kits', jobId] })
      void client.invalidateQueries({ queryKey: ['jobs'] })
    },
  })

  const job = query.data
  const preparation = prepared.data ?? null
  const code = query.error instanceof LoadError ? query.error.code : null
  const unauthorized = code === 'unauthorized'

  useEffect(() => {
    if (unauthorized) void navigate({ to: '/sign-in' })
  }, [unauthorized, navigate])

  // A job nobody has looked at yet: start the work, once, without being asked.
  useEffect(() => {
    // A guest checks fit by hand: nothing starts by itself, and nothing starts on a guess.
    if (guest !== false) return
    if (!job || prepared.isPending || prepared.isError) return
    if (autoStarted.current || preparation !== null) return
    if (job.stage !== 'saved' || job.status !== 'saved') return
    autoStarted.current = true
    start.mutate({})
  }, [guest, job, prepared.isPending, prepared.isError, preparation, start])

  // When the work finishes, read the results it saved.
  const status = preparation?.status ?? null
  useEffect(() => {
    const before = lastStatus.current
    lastStatus.current = status
    if (before === 'running' && status !== null && status !== 'running') {
      void client.invalidateQueries({ queryKey: ['fit-evaluations', jobId] })
      void client.invalidateQueries({ queryKey: ['kits', jobId] })
      void client.invalidateQueries({ queryKey: ['preparations'] })
    }
  }, [status, client, jobId])

  if (query.isPending || unauthorized) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading this job"
        className="mx-auto max-w-[880px] animate-pulse"
      >
        <div className="h-9 w-2/3 rounded-md bg-surface-sunken" />
        <div className="mt-4 h-40 rounded-2xl bg-surface-sunken" />
      </div>
    )
  }

  if (query.isError || !job) {
    const missing = code === 'not_found'
    return (
      <div className="mx-auto flex max-w-[880px] flex-col gap-3">
        <Link to="/jobs" className={BACK}>
          Back to my jobs
        </Link>
        <Problem
          title={
            missing
              ? 'We could not find this job'
              : 'We could not load this job'
          }
          body={
            missing
              ? 'It may have been deleted, or the address is wrong.'
              : jobsCopy(code ?? 'unexpected').body
          }
        >
          {missing ? (
            <Link to="/jobs" className={BTN_PRIMARY}>
              Go to your jobs
            </Link>
          ) : (
            <button
              type="button"
              className={BTN_PRIMARY}
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {query.isFetching ? 'Retrying…' : 'Retry'}
            </button>
          )}
        </Problem>
      </div>
    )
  }

  const eligible = job.stage === 'saved' && job.status === 'saved'
  const startCode = start.error instanceof LoadError ? start.error.code : null
  const running =
    preparation?.status === 'running' ||
    (preparation === null && (start.isPending || prepared.isFetching))
  // One track for the whole page: chosen here, or prepared for, or the closest by title.
  const kindTracks = (tracks.data ?? []).filter((t) => t.kind === job.kind)
  const trackId = bestTrack(
    kindTracks,
    job.title,
    pick ?? preparation?.trackId ?? null,
  )
  const fitLeft = left(usage.data, 'evaluate')
  const cvLeft = left(usage.data, 'tailor')
  const usedUp = fitLeft === 0 || cvLeft === 0
  const studies =
    (usage.data?.items.find((i) => i.workflow === 'research')?.limit ?? 0) > 0
  const href = safeHref(job.sourceUrl)
  const host = sourceHost(job.sourceUrl)
  const documents =
    job.kind === 'gig' ? 'CV and proposal' : 'CV and cover letter'
  const settled = !running && !prepared.isPending && !prepared.isError
  const showFit = settled
  const showKit =
    guest !== true && settled && preparation?.status !== 'needs_decision'
  // Steps are numbered in the order shown, counting only the ones on screen.
  const shown = [
    ...(showFit ? ['fit'] : []),
    ...(showKit ? ['kit'] : []),
    ...(guest !== true ? ['people'] : []),
    'track',
  ]
  const stepOf = (step: string) => shown.indexOf(step) + 1

  return (
    <div className="mx-auto flex w-full max-w-[880px] flex-col gap-5">
      <Link to="/jobs" className={BACK}>
        Back to my jobs
      </Link>

      <header>
        <h1 className="break-words font-display text-[28px] font-bold tracking-tight text-ink">
          {job.title}
        </h1>
        <p className="mt-1.5 break-words text-sm text-muted">
          {job.company}
          {job.location ? ` · ${job.location}` : ''}
          {href && host ? (
            <>
              {' · '}
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-accent-soft-ink underline"
              >
                Read the posting on {host}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </>
          ) : null}
        </p>
      </header>

      {job.flag === 'review' ? (
        <p className="rounded-xl bg-warn-bg p-4 text-sm text-warn-ink">
          <strong>Check this posting.</strong> Parts of its text looked like
          instructions or were hidden, so we kept only what a reader sees.
        </p>
      ) : null}

      {prepared.isError ? (
        <Problem
          title="We could not check on this job"
          body="Nothing was lost. Try again in a moment."
        >
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={prepared.isFetching}
            onClick={() => void prepared.refetch()}
          >
            {prepared.isFetching ? 'Trying…' : 'Try again'}
          </button>
        </Problem>
      ) : guest === true ? null : prepared.isPending ? (
        <div
          aria-busy="true"
          aria-label="Checking on this job"
          className="h-28 animate-pulse rounded-2xl bg-surface-sunken"
        />
      ) : (
        <PrepareBanner
          preparation={preparation}
          idle={!eligible}
          startCode={startCode}
          onStart={() => start.mutate(trackId ? { trackId } : {})}
          onAnyway={() =>
            start.mutate(trackId ? { trackId, anyway: true } : { anyway: true })
          }
          track={
            kindTracks.length > 1 && trackId ? (
              <TrackChoice
                tracks={kindTracks}
                value={trackId}
                onChange={setPick}
              />
            ) : null
          }
          allowance={readyLine({ fit: fitLeft, cv: cvLeft })}
          upgrade={usedUp}
          onSkip={() => skip.mutate()}
          skipping={skip.isPending}
          busy={start.isPending}
        />
      )}

      {(startCode !== null && preparation !== null) || skip.isError ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          {skip.isError
            ? 'We could not remove that job. Nothing changed.'
            : prepareCopy(startCode).body}
        </p>
      ) : null}

      {showFit ? (
        <Section n={stepOf('fit')} title="How well you fit">
          <LeftThisMonth workflow="evaluate" noun="fit checks" />
          <FitStep
            key={trackId}
            jobId={jobId}
            kind={job.kind}
            trackId={trackId}
            locked
          />
        </Section>
      ) : null}

      {showKit ? (
        <Section n={stepOf('kit')} title={`Your ${documents}`}>
          <LeftThisMonth workflow="tailor" noun="CVs and letters" />
          <KitStep
            key={trackId}
            jobId={jobId}
            kind={job.kind}
            job={job}
            trackId={trackId}
            locked
          />
        </Section>
      ) : null}

      {/* Writing to a person is part of applying, so it comes before tracking. */}
      {guest === true ? (
        <NeedsAccount title="Your CV, cover letter and people to contact">
          A free account writes a CV and cover letter for this job from your
          confirmed facts, checks every line, and helps you find someone to
          write to.
        </NeedsAccount>
      ) : (
        <Section n={stepOf('people')} title="People to contact">
          <JobPeople jobId={jobId} />
        </Section>
      )}

      <Section n={stepOf('track')} title="Apply and keep track">
        <TrackStep job={job} />
      </Section>

      <footer className="flex flex-col gap-2 border-t border-border pt-4">
        <details className="text-sm text-muted">
          <summary className="min-h-8 cursor-pointer font-semibold">
            Read the posting text we saved
          </summary>
          <pre className="mt-2 max-h-96 overflow-auto rounded-2xl border border-border bg-bg p-4 font-sans text-sm leading-relaxed break-words whitespace-pre-wrap text-body">
            {job.description}
          </pre>
        </details>
        <details className="text-sm text-muted">
          <summary className="min-h-8 cursor-pointer font-semibold">
            Wrong kind of work? It is saved as a{' '}
            {kindLabel(job.kind).toLowerCase()}.
          </summary>
          <label className="mt-2 flex flex-wrap items-center gap-2 font-bold text-ink">
            What kind of work is it?
            <select
              className="min-h-11 rounded-lg border border-border bg-surface px-3 text-sm font-normal"
              value={job.kind}
              disabled={changeKind.isPending}
              onChange={(event) => {
                const next = event.target.value
                if (isKind(next)) changeKind.mutate(next)
              }}
            >
              {OPPORTUNITY_KINDS.map((option) => (
                <option key={option} value={option}>
                  {kindLabel(option)}
                </option>
              ))}
            </select>
          </label>
          {changeKind.isError ? (
            <p role="alert" className="mt-1 text-xs font-bold text-bad-ink">
              We could not change that. Nothing changed.
            </p>
          ) : null}
        </details>
        {guest === false && studies ? (
          <details className="text-sm text-muted">
            <summary className="min-h-8 cursor-pointer font-semibold">
              Use this job in your job study
            </summary>
            <p className="mt-1 mb-2">
              Mark the tracks this job suits. The job study reads the jobs you
              mark to show what they keep asking for.
            </p>
            <CouldDo jobId={jobId} kind={job.kind} />
          </details>
        ) : null}
        <RemoveJob job={job} />
      </footer>
    </div>
  )
}

/** Hide a job, which can be undone under Finished, or delete it for good. */
function RemoveJob({ job }: { job: JobFull }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const [asking, setAsking] = useState(false)
  const remove = useMutation({
    mutationFn: async (how: 'hide' | 'delete') => {
      const result = await (how === 'hide'
        ? setJobStatus(job.id, 'dismissed')
        : deleteJob(job.id))
      if (!result.ok) throw new LoadError(result.code)
    },
    onSuccess: async () => {
      await Promise.all(
        ['jobs', 'preparations'].map((name) =>
          client.invalidateQueries({ queryKey: [name] }),
        ),
      )
      void navigate({ to: '/jobs' })
    },
  })
  const button = 'min-h-11 text-sm font-bold text-muted underline'
  return (
    <div className="flex flex-wrap items-center gap-x-5">
      {asking ? (
        <>
          <p className="text-sm font-bold text-bad-ink">
            Delete this job, its CV and its notes for good?
          </p>
          <button
            type="button"
            className="min-h-11 text-sm font-bold text-bad-ink underline"
            disabled={remove.isPending}
            onClick={() => remove.mutate('delete')}
          >
            Delete for good
          </button>
          <button
            type="button"
            className={button}
            disabled={remove.isPending}
            onClick={() => setAsking(false)}
          >
            Keep it
          </button>
        </>
      ) : (
        <>
          {job.status === 'saved' ? (
            <button
              type="button"
              className={button}
              disabled={remove.isPending}
              onClick={() => remove.mutate('hide')}
            >
              Hide this job
            </button>
          ) : null}
          <button
            type="button"
            className={button}
            disabled={remove.isPending}
            onClick={() => setAsking(true)}
          >
            Delete
          </button>
        </>
      )}
      {remove.isError ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          That did not work. Nothing changed.
        </p>
      ) : null}
    </div>
  )
}

/** "For your Full-stack track", with a way to use another one for this job. */
function TrackChoice({
  tracks,
  value,
  onChange,
}: {
  tracks: readonly { id: string; name: string }[]
  value: string
  onChange: (id: string) => void
}) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm text-ink">
      For your
      <select
        aria-label="Track used for this job"
        className="min-h-11 rounded-lg border border-border bg-surface px-3 text-sm font-bold"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {tracks.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      track
    </label>
  )
}
