import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Icon } from '#/components/ui/icons'
import { IconButton } from '#/components/ui/icon-button'
import { useCelebrations } from '#/lib/celebrations'
import { appliedCount, listJobs, trackJob } from '#/lib/jobs-api'
import type { TrackingChange } from '#/lib/jobs-api'
import { momentFor } from '#/lib/moments'
import { useErrorToast } from '#/lib/notifications'
import { listPreparations } from '#/lib/prepare-api'
import { EMPTY_QUEUE, buildQueue } from '#/lib/queue-view'
import { NEWS, stillWaiting, weekSummary } from '#/lib/tracking-view'

const MAX_SHOWN = 12

/** What needs the person next, read from their saved jobs and the work in progress. */
function useNextSteps() {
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
  const items =
    jobs.data && preparations.data
      ? buildQueue(jobs.data, preparations.data)
      : []
  return {
    jobs: jobs.data,
    items,
    week: jobs.data ? weekSummary(jobs.data) : null,
    loaded: jobs.isSuccess && preparations.isSuccess,
  }
}

/** The bell at the top right: a count of next steps, and a drawer that lists them. */
export function NextStepsBell() {
  const client = useQueryClient()
  const { celebrate } = useCelebrations()
  const toastError = useErrorToast()
  const { jobs, items, week, loaded } = useNextSteps()
  const [open, setOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const bellRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    // Everything behind the drawer is out of reach while it is open.
    const shell = document.getElementById('app-shell')
    shell?.setAttribute('inert', '')
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      shell?.removeAttribute('inert')
      document.body.style.overflow = overflow
    }
  }, [open])

  function close() {
    setOpen(false)
    // After the page behind is reachable again, so focus can land on the bell.
    window.setTimeout(() => bellRef.current?.focus(), 0)
  }

  async function answer(jobId: string, change: TrackingChange) {
    const job = jobs?.find((j) => j.id === jobId)
    if (!job) return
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

  const count = items.length
  const label =
    count === 0
      ? 'Your next steps: nothing waiting'
      : `Your next steps: ${count} waiting`

  return (
    <>
      <button
        ref={bellRef}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="relative grid size-11 place-items-center rounded-full border border-border bg-surface text-ink hover:bg-surface-muted"
      >
        <Icon name="bell" size={20} />
        {count > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-accent-strong px-1 text-[11px] leading-5 font-bold text-on-fill"
          >
            {count > 9 ? '9+' : count}
          </span>
        ) : null}
      </button>
      {open
        ? createPortal(
            <div className="fixed inset-0 z-50">
              <button
                type="button"
                aria-label="Close your next steps"
                tabIndex={-1}
                onClick={close}
                className="absolute inset-0 size-full cursor-default bg-ink/30"
              />
              <aside
                role="dialog"
                aria-modal="true"
                aria-labelledby="next-heading"
                className="absolute inset-y-0 right-0 flex w-full max-w-sm flex-col gap-3 overflow-y-auto border-l border-border bg-bg p-4 shadow-xl"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2
                    id="next-heading"
                    className="font-display text-xl font-bold tracking-tight text-ink"
                  >
                    Your next steps
                  </h2>
                  <button
                    ref={closeRef}
                    type="button"
                    aria-label="Close"
                    onClick={close}
                    className="grid size-11 place-items-center rounded-full text-ink hover:bg-surface-muted"
                  >
                    <Icon name="x" size={20} />
                  </button>
                </div>
                {week !== null ? (
                  <p className="text-sm text-muted">{week}</p>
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
                        className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl border border-border bg-surface p-4 transition hover:bg-surface-muted/50"
                      >
                        <div className="min-w-0 flex-[1_1_14rem]">
                          <p className="break-words font-bold text-ink">
                            <Link
                              onClick={() => setOpen(false)}
                              to="/jobs/$jobId"
                              params={{ jobId: item.jobId }}
                              aria-label={`${item.title} at ${item.company}: ${item.action}`}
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
                              onClick={() =>
                                void answer(item.jobId, NEWS.interview)
                              }
                            />
                            <IconButton
                              small
                              icon="x"
                              tone={
                                confirming === item.jobId ? 'danger' : 'ghost'
                              }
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
                              onClick={() =>
                                void answer(item.jobId, stillWaiting())
                              }
                            />
                          </div>
                        ) : (
                          <span
                            aria-hidden="true"
                            className="shrink-0 text-faint"
                          >
                            <Icon name="arrow-right" size={20} />
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </aside>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
