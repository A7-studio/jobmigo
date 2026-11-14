import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AddJob } from '#/components/jobs/add-job'
import { Icon } from '#/components/ui/icons'
import { IconButton } from '#/components/ui/icon-button'
import { useErrorToast } from '#/lib/notifications'
import { useCelebrations } from '#/lib/celebrations'
import { appliedCount, listJobs, trackJob } from '#/lib/jobs-api'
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
  const [confirming, setConfirming] = useState<string | null>(null)
  const toastError = useErrorToast()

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
    const appliedBefore = (await appliedCount()) ?? 1
    const result = await trackJob(jobId, change)
    setBusyId(null)
    if (!result.ok) {
      toastError('We could not save that. Nothing changed. Try again.')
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
                  className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl border border-border bg-surface p-4 transition hover:bg-surface-muted/50"
                >
                  <div className="min-w-0 flex-[1_1_14rem]">
                    <p className="break-words font-bold text-ink">
                      <Link
                        to="/jobs/$jobId"
                        params={{ jobId: item.jobId }}
                        aria-label={`${item.action}: ${item.title} at ${item.company}`}
                        className="after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:underline"
                      >
                        {item.title}
                      </Link>
                    </p>
                    <p className="text-sm text-muted">
                      {item.company} · {item.note}
                    </p>
                  </div>
                  {item.kind === 'followup' ? (
                    <div
                      role="group"
                      aria-label={`Any news about ${item.title}?`}
                      className="relative z-10 flex shrink-0 items-center gap-1"
                    >
                      <span className="mr-1 text-xs font-semibold text-muted max-sm:sr-only">
                        Any news?
                      </span>
                      <IconButton
                        small
                        icon="trophy"
                        tone="ghost"
                        label={`Got an interview: ${item.title}`}
                        tip="Got an interview"
                        disabled={busyId === item.jobId}
                        onClick={() => void answer(item.jobId, NEWS.interview)}
                      />
                      <IconButton
                        small
                        icon="x"
                        tone={confirming === item.jobId ? 'danger' : 'ghost'}
                        label={
                          confirming === item.jobId
                            ? `Tap again to confirm it was rejected: ${item.title}`
                            : `Rejected: ${item.title}`
                        }
                        tip={
                          confirming === item.jobId
                            ? 'Tap again to confirm'
                            : 'Rejected'
                        }
                        disabled={busyId === item.jobId}
                        onClick={() => {
                          if (confirming === item.jobId) {
                            setConfirming(null)
                            void answer(item.jobId, NEWS.rejected)
                            return
                          }
                          // Closing an application is not undone by a tap: ask once.
                          setConfirming(item.jobId)
                          setTimeout(
                            () =>
                              setConfirming((c) =>
                                c === item.jobId ? null : c,
                              ),
                            4000,
                          )
                        }}
                      />
                      <IconButton
                        small
                        icon="clock"
                        tone="ghost"
                        label={`Still waiting, ask me again in a week: ${item.title}`}
                        tip="Still waiting"
                        disabled={busyId === item.jobId}
                        onClick={() => void answer(item.jobId, stillWaiting())}
                      />
                    </div>
                  ) : (
                    <span aria-hidden="true" className="shrink-0 text-faint">
                      <Icon name="arrow-right" size={20} />
                    </span>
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
