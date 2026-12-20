import { useEffect, useState } from 'react'
import { Link, createFileRoute, notFound } from '@tanstack/react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useApplyQueue } from '#/components/apply/apply-queue-card'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import {
  listenForExtension,
  mayUseApplyQueue,
  readyLine,
  startInExtension,
  startProblem,
  startable,
} from '#/lib/apply-queue'
import type { QueueItem } from '#/lib/apply-queue'
import { getMe } from '#/lib/auth.functions'
import { trackJob } from '#/lib/jobs-api'

export const Route = createFileRoute('/_app/apply')({
  beforeLoad: async () => {
    const result = await getMe()
    // Private while it is tried out: for anyone else this page does not exist.
    if (!result.ok || !mayUseApplyQueue(result.me)) throw notFound()
  },
  head: () => ({ meta: [{ title: 'Apply | Jobmigo' }] }),
  component: ApplyPage,
})

const BANDS = {
  strong: 'Strong fit',
  good: 'Good fit',
  stretch: 'Stretch',
  poor: 'Weak fit',
} as const

function ApplyPage() {
  const queue = useApplyQueue()
  const client = useQueryClient()
  const [extension, setExtension] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => listenForExtension(() => setExtension(true)), [])

  const applied = useMutation({
    mutationFn: async (jobId: string) => {
      const result = await trackJob(jobId, { stage: 'applied' })
      if (!result.ok) throw new Error(result.code)
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['apply-queue'] })
      void client.invalidateQueries({ queryKey: ['jobs'] })
    },
    onError: () => setProblem('That was not saved. Try again.'),
  })

  async function start(item: QueueItem) {
    setProblem(null)
    setBusy(true)
    const failed = await startInExtension(item.jobId)
    setBusy(false)
    if (failed) setProblem(startProblem(failed))
  }

  const items = queue.data ?? []
  const ready = startable(items)
  const first = ready.at(0)

  return (
    <div className="w-full max-w-3xl">
      <h1 className="text-3xl font-semibold">Apply</h1>
      <p className="mt-1 text-muted">
        Jobs with a CV made for them, best fit first. You check and submit every
        form yourself.
      </p>

      {problem ? (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-border bg-surface p-4 text-sm"
        >
          {problem}
        </p>
      ) : null}

      {queue.isPending ? (
        <div
          aria-busy="true"
          aria-label="Loading your queue"
          className="mt-4 h-24 animate-pulse rounded-2xl bg-surface-sunken"
        />
      ) : queue.isError ? (
        <div role="alert" className="mt-4">
          <p>We could not load your queue.</p>
          <button
            type="button"
            className={`${BTN} mt-2`}
            onClick={() => void queue.refetch()}
          >
            Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-border bg-surface p-5">
          <p className="font-bold">Nothing is ready to apply to yet</p>
          <p className="mt-1 text-sm text-muted">
            Keep a job on Today and Jobmigo makes its CV. It then appears here.
          </p>
          <Link to="/today" className={`${BTN} mt-3 inline-flex items-center`}>
            Go to Today
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
            <div>
              <h2 className="font-bold">{readyLine(ready.length)}</h2>
              <p className="text-sm text-muted">
                {extension
                  ? 'Press Apply on the posting. The extension fills the form when you reach it.'
                  : 'The private extension is not running here. You can still open each job and apply by hand.'}
              </p>
            </div>
            {extension && first ? (
              <button
                type="button"
                className={BTN_PRIMARY}
                disabled={busy}
                onClick={() => void start(first)}
              >
                {busy ? 'Opening…' : 'Start applying'}
              </button>
            ) : null}
          </div>
          <ul className="mt-4 flex flex-col gap-3">
            {items.map((item) => (
              <li
                key={item.jobId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4"
              >
                <div className="min-w-0 flex-1 basis-60">
                  <Link
                    to="/jobs/$jobId"
                    params={{ jobId: item.jobId }}
                    className="font-bold text-ink underline-offset-4 hover:underline"
                  >
                    {item.title}
                  </Link>
                  <p className="text-sm text-muted">
                    {[
                      item.company,
                      item.location,
                      item.band && BANDS[item.band],
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {item.fixFirst ? (
                    <Link
                      to="/jobs/$jobId"
                      params={{ jobId: item.jobId }}
                      className={`${BTN} inline-flex items-center`}
                    >
                      Fix the CV first
                    </Link>
                  ) : extension ? (
                    <button
                      type="button"
                      className={BTN}
                      disabled={busy}
                      onClick={() => void start(item)}
                      aria-label={`Apply to ${item.title} at ${item.company}`}
                    >
                      Apply
                    </button>
                  ) : (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className={`${BTN} inline-flex items-center`}
                      aria-label={`Open posting: ${item.title} at ${item.company}`}
                    >
                      Open posting
                    </a>
                  )}
                  <button
                    type="button"
                    className={BTN}
                    disabled={applied.isPending}
                    onClick={() => {
                      setProblem(null)
                      applied.mutate(item.jobId)
                    }}
                    aria-label={`I applied to ${item.title} at ${item.company}`}
                  >
                    I applied
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
