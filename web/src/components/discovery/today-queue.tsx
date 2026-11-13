import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AddJob } from '#/components/jobs/add-job'
import { BTN_PRIMARY_SM } from '#/components/cv/parts'
import { Icon } from '#/components/ui/icons'
import { IconButton, Tip, iconButtonClass } from '#/components/ui/icon-button'
import { useCelebrations } from '#/lib/celebrations'
import { listJobs, trackJob } from '#/lib/jobs-api'
import type { TrackingChange } from '#/lib/jobs-api'
import { momentFor } from '#/lib/moments'
import { NEWS, stillWaiting, weekSummary } from '#/lib/tracking-view'
import { listPreparations } from '#/lib/prepare-api'
import { needsSetup } from '#/lib/setup-view'
import { listTracks } from '#/lib/tracks-api'
import { SetupCard } from './setup-card'
import { EMPTY_QUEUE, buildQueue } from '#/lib/queue-view'

const MAX_SHOWN = 8

/** The first thing on Today: paste a job you found, then what needs you next. */
export function TodayQueue() {
  const navigate = useNavigate()
  const client = useQueryClient()
  const { celebrate } = useCelebrations()
  const [reset, setReset] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  const jobs = useQuery({
    queryKey: ['jobs', 'saved'],
    queryFn: async () => {
      const result = await listJobs('saved')
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
  })
  const preparations = useQuery({
    queryKey: ['preparations'],
    queryFn: async () => {
      const result = await listPreparations()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
    refetchInterval: (q) =>
      q.state.data?.some((p) => p.status === 'running') ? 3000 : false,
  })

  const tracks = useQuery({
    queryKey: ['tracks'],
    queryFn: async () => {
      const result = await listTracks()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
  })
  const [welcomed, setWelcomed] = useState(false)

  async function answer(jobId: string, change: TrackingChange) {
    const job = jobs.data?.find((j) => j.id === jobId)
    if (!job || !jobs.data) return
    setBusyId(jobId)
    setFailed(false)
    const appliedBefore = jobs.data.filter((j) => j.appliedAt !== null).length
    const result = await trackJob(jobId, change)
    setBusyId(null)
    if (!result.ok) {
      setFailed(true)
      return
    }
    const moves = change.stage !== undefined || change.outcome !== undefined
    const moment = moves ? momentFor(job, result.data, appliedBefore) : null
    if (moment) celebrate(moment)
    await client.invalidateQueries({ queryKey: ['jobs'] })
    await client.invalidateQueries({ queryKey: ['job-workspace', jobId] })
  }

  const week = jobs.data ? weekSummary(jobs.data) : null
  const items =
    jobs.data && preparations.data
      ? buildQueue(jobs.data, preparations.data)
      : []
  const loaded = jobs.isSuccess && preparations.isSuccess

  return (
    <div className="mt-6 flex flex-col gap-6">
      {tracks.isSuccess && needsSetup(tracks.data) && !welcomed ? (
        <SetupCard onDone={() => setWelcomed(true)} />
      ) : null}
      {welcomed ? (
        <p
          role="status"
          className="rounded-2xl bg-good-bg p-4 text-sm font-semibold text-good-ink"
        >
          All set. We are searching now. Jobs that fit will appear below in a
          minute.
        </p>
      ) : null}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="paste-heading"
          className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5"
        >
          <div>
            <h2
              id="paste-heading"
              className="font-display text-xl font-bold tracking-tight text-ink"
            >
              Found a job you like?
            </h2>
            <p className="mt-1 text-sm text-muted">
              Paste its link. We check how well you fit and write your CV and
              cover letter for it.
            </p>
          </div>
          <AddJob
            embedded
            key={reset}
            onUnauthorized={() => void navigate({ to: '/sign-in' })}
            onClose={() => setReset((n) => n + 1)}
            onSaved={(job) =>
              void navigate({ to: '/jobs/$jobId', params: { jobId: job.id } })
            }
          />
        </section>

        <section aria-labelledby="next-heading" className="flex flex-col gap-3">
          <h2
            id="next-heading"
            className="font-display text-xl font-bold tracking-tight text-ink"
          >
            Your next steps
          </h2>
          {week !== null ? <p className="text-sm text-muted">{week}</p> : null}
          {failed ? (
            <p role="alert" className="text-sm font-bold text-bad-ink">
              We could not save that. Nothing changed. Try again.
            </p>
          ) : null}
          {!loaded ? (
            <div
              role="status"
              aria-label="Loading your next steps"
              className="h-16 animate-pulse rounded-2xl bg-surface-sunken"
            />
          ) : items.length === 0 ? (
            <p className="rounded-2xl border border-border bg-surface p-5 text-sm text-muted">
              {EMPTY_QUEUE}
            </p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {items.slice(0, MAX_SHOWN).map((item) => (
                <li
                  key={item.key}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4"
                >
                  <div className="min-w-0">
                    <p className="break-words font-bold text-ink">
                      {item.title}
                    </p>
                    <p className="text-sm text-muted">
                      {item.company} · {item.note}
                    </p>
                  </div>
                  {item.kind === 'followup' ? (
                    <div
                      role="group"
                      aria-label={`Any news about ${item.title}?`}
                      className="flex flex-wrap gap-2"
                    >
                      <IconButton
                        small
                        icon="trophy"
                        tone="primary"
                        label={`Got an interview: ${item.title}`}
                        tip="Got an interview"
                        showLabel
                        disabled={busyId === item.jobId}
                        onClick={() => void answer(item.jobId, NEWS.interview)}
                      />
                      <IconButton
                        small
                        icon="x"
                        label={`Rejected: ${item.title}`}
                        tip="Rejected"
                        disabled={busyId === item.jobId}
                        onClick={() => void answer(item.jobId, NEWS.rejected)}
                      />
                      <IconButton
                        small
                        icon="clock"
                        label={`Still waiting, ask me again in a week: ${item.title}`}
                        tip="Still waiting"
                        disabled={busyId === item.jobId}
                        onClick={() => void answer(item.jobId, stillWaiting())}
                      />
                      <Link
                        to="/jobs/$jobId"
                        params={{ jobId: item.jobId }}
                        aria-label={`Open ${item.title}`}
                        className={iconButtonClass('quiet', false, true)}
                      >
                        <Icon name="arrow-right" />
                        <Tip>Open</Tip>
                      </Link>
                    </div>
                  ) : (
                    <Link
                      to="/jobs/$jobId"
                      params={{ jobId: item.jobId }}
                      className={BTN_PRIMARY_SM}
                    >
                      {item.action}
                      <span className="sr-only">: {item.title}</span>
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
