import { useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApplyQueueCard } from '#/components/apply/apply-queue-card'
import { BTN, Problem } from '#/components/cv/parts'
import { BIG, Said } from '#/components/discovery/ask'
import type { News } from '#/components/discovery/news-card'
import { JobLineRow } from '#/components/jobs/job-line'
import { mayUseApplyQueue } from '#/lib/apply-queue'
import { useCelebrations } from '#/lib/celebrations'
import { listJobs, setJobStatus, trackJob } from '#/lib/jobs-api'
import type { Job } from '#/lib/jobs-api'
import { momentFor } from '#/lib/moments'
import { jobGroups } from '#/lib/my-jobs'
import type { JobLine } from '#/lib/my-jobs'
import { putBack } from '#/lib/put-back'
import type { Undo } from '#/lib/put-back'
import { NEWS } from '#/lib/tracking-view'
import { useMe } from '#/lib/useMe'
import { useToday, value } from '#/lib/use-today'

export const Route = createFileRoute('/_app/jobs')({
  head: () => ({ meta: [{ title: 'My jobs | Jobmigo' }] }),
  component: JobsPage,
})

/** Every job in one list, by whose turn it is. Pressing one shows the only next step. */
function JobsPage() {
  const client = useQueryClient()
  const me = useMe()
  const { celebrate, dismiss } = useCelebrations()
  const { cards, jobs, preparing, failed } = useToday()
  const hidden = useQuery({
    queryKey: ['jobs', 'dismissed'],
    queryFn: () => value(listJobs('dismissed')),
    retry: false,
  })
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [undo, setUndo] = useState<Undo>(null)
  const [problem, setProblem] = useState(false)

  const refresh = () =>
    Promise.all(
      ['jobs', 'preparations', 'discovery-matches'].map((name) =>
        client.invalidateQueries({ queryKey: [name] }),
      ),
    )

  async function save(
    change: () => Promise<boolean>,
    said: string,
    back: Undo = null,
  ) {
    setBusy(true)
    setProblem(false)
    const ok = await change()
    setNotice(ok ? said : '')
    setUndo(ok ? back : null)
    setProblem(!ok)
    if (ok) setOpen(null)
    await refresh()
    setBusy(false)
  }

  const tell = (job: Job, news: News) =>
    save(
      async () => {
        const result = await trackJob(job.id, NEWS[news])
        const moment = result.ok ? momentFor(job, result.data, 1) : null
        if (moment) celebrate(moment)
        return result.ok
      },
      'Saved.',
      putBack([job]),
    )

  const restore = (job: Job) =>
    save(async () => (await setJobStatus(job.id, 'saved')).ok, 'Put back.', {
      text: 'Hidden.',
      back: async () => (await setJobStatus(job.id, 'dismissed')).ok,
    })

  const groups = cards
    ? jobGroups({
        jobs,
        cards,
        hidden: hidden.data ?? [],
        writing: new Set(preparing.map((p) => p.jobId)),
      })
    : null
  const none = groups && Object.values(groups).every((g) => g.length === 0)

  const rows = (lines: readonly JobLine[]) => (
    <ul>
      {lines.map((line) => (
        <JobLineRow
          key={line.job.id}
          line={line}
          open={open === line.job.id}
          busy={busy}
          onToggle={() => setOpen(open === line.job.id ? null : line.job.id)}
          onNews={(news) => void tell(line.job, news)}
          onRestore={() => void restore(line.job)}
        />
      ))}
    </ul>
  )
  const group = (title: string, lines: readonly JobLine[]) =>
    lines.length > 0 ? (
      <section aria-label={title}>
        <h2 className="text-sm font-bold text-muted">{title}</h2>
        {rows(lines)}
      </section>
    ) : null

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <h1 className="font-display text-[28px] leading-tight font-bold text-ink">
        My jobs
      </h1>
      <Said
        notice={notice}
        busy={busy}
        onUndo={
          undo
            ? () => {
                dismiss()
                void save(undo.back, undo.text)
              }
            : null
        }
      />
      {problem ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          That was not saved. Try again.
        </p>
      ) : null}

      {failed ? (
        <Problem
          title="We could not load your jobs"
          body="Your jobs are safe. Try again in a moment."
        >
          <button type="button" className={BTN} onClick={() => void refresh()}>
            Try again
          </button>
        </Problem>
      ) : groups === null ? (
        <div
          role="status"
          aria-label="Loading your jobs"
          className="flex animate-pulse flex-col gap-3"
        >
          <div className="h-16 rounded-2xl bg-surface-sunken" />
          <div className="h-16 rounded-2xl bg-surface-sunken" />
        </div>
      ) : none ? (
        <>
          <p className="text-ink">
            Nothing here yet. Say Yes to a job and it shows up here.
          </p>
          <Link to="/find" className={BIG}>
            Find a job
          </Link>
        </>
      ) : (
        <>
          {group('Your turn', groups.turn)}
          {group('We are writing the CV', groups.writing)}
          {group('Waiting for them', groups.waiting)}
          {groups.finished.length > 0 ? (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-muted">
                Finished ({groups.finished.length})
              </summary>
              {rows(groups.finished)}
            </details>
          ) : null}
        </>
      )}
      {me.data?.ok && mayUseApplyQueue(me.data.me) ? <ApplyQueueCard /> : null}
    </div>
  )
}
