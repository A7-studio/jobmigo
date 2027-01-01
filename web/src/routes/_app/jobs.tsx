import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApplyQueueCard } from '#/components/apply/apply-queue-card'
import { BTN, Problem } from '#/components/cv/parts'
import { BIG, Said } from '#/components/discovery/ask'
import type { News } from '#/components/discovery/news-card'
import { JobLineRow } from '#/components/jobs/job-line'
import { JobPanel } from '#/components/jobs/job-panel'
import { mayUseApplyQueue } from '#/lib/apply-queue'
import { useCelebrations } from '#/lib/celebrations'
import { listJobs, setJobStatus, trackJob } from '#/lib/jobs-api'
import type { Job } from '#/lib/jobs-api'
import { momentFor } from '#/lib/moments'
import { jobGroups, tally } from '#/lib/my-jobs'
import type { JobLine } from '#/lib/my-jobs'
import { putBack } from '#/lib/put-back'
import type { Undo } from '#/lib/put-back'
import { NEWS } from '#/lib/tracking-view'
import { useMe } from '#/lib/useMe'
import { useToday, value } from '#/lib/use-today'

export const Route = createFileRoute('/_app/jobs')({
  head: () => ({ meta: [{ title: 'My jobs | Jobmigo' }] }),
  // `job`: the one that was pressed, so Back returns to the list.
  validateSearch: (search: Record<string, unknown>): { job?: string } =>
    typeof search.job === 'string' ? { job: search.job } : {},
  component: JobsPage,
})

const WIDE = '(min-width: 64rem)'
/** Room for the list and one job side by side (Tailwind's `lg`). */
const useWide = () =>
  useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(WIDE)
      media.addEventListener('change', changed)
      return () => media.removeEventListener('change', changed)
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  )

/** Every job by whose turn it is, and the one that was pressed with its only next step. */
function JobsPage() {
  const client = useQueryClient()
  const navigate = useNavigate()
  const { job: picked } = Route.useSearch()
  const wide = useWide()
  const heading = useRef<HTMLHeadingElement>(null)
  const me = useMe()
  const { celebrate, dismiss } = useCelebrations()
  const { cards, jobs, preparing, failed } = useToday()
  const hidden = useQuery({
    queryKey: ['jobs', 'dismissed'],
    queryFn: () => value(listJobs('dismissed')),
    retry: false,
  })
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

  /** An answer moves the job to another group. Keep showing it, not the next in line. */
  const stay = (id: string) =>
    navigate({
      to: '/jobs',
      search: { job: id },
      replace: true,
      resetScroll: false,
    })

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
    await refresh()
    setBusy(false)
  }

  const tell = (job: Job, news: News) => {
    void stay(job.id)
    return save(
      async () => {
        const result = await trackJob(job.id, NEWS[news])
        const moment = result.ok ? momentFor(job, result.data, 1) : null
        if (moment) celebrate(moment)
        return result.ok
      },
      'Saved.',
      putBack([job]),
    )
  }

  const restore = (job: Job) =>
    save(async () => (await setJobStatus(job.id, 'saved')).ok, 'Put back.', {
      text: 'Removed.',
      back: async () => (await setJobStatus(job.id, 'dismissed')).ok,
    })

  /** Off the list, not deleted: it waits under Finished with its CV. */
  const remove = (job: Job) => {
    // The one that was open is gone, so show the next in line.
    if (job.id === picked) {
      void navigate({
        to: '/jobs',
        search: {},
        replace: true,
        resetScroll: false,
      })
    }
    dismiss()
    return save(
      async () => (await setJobStatus(job.id, 'dismissed')).ok,
      'Removed.',
      {
        text: 'Put back.',
        back: async () => (await setJobStatus(job.id, 'saved')).ok,
      },
    )
  }

  const groups = cards
    ? jobGroups({
        jobs,
        cards,
        hidden: hidden.data ?? [],
        writing: new Set(preparing.map((p) => p.jobId)),
      })
    : null
  const lines = groups ? Object.values(groups).flat() : []
  const none = groups !== null && lines.length === 0
  const asked = lines.find((l) => l.job.id === picked)
  // With room for both, a job is always open. On a phone, the list comes first.
  const shown = asked ?? (wide ? lines.at(0) : undefined)
  const list = wide || !shown
  const sum = tally(lines.map((l) => l.job))

  // On a phone a job is a screen of its own: start at its name.
  const shownId = shown?.job.id
  useEffect(() => {
    if (wide || !shownId) return
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [wide, shownId])

  const rows = (of: readonly JobLine[], yours = false) => (
    <ul className="flex flex-col gap-1">
      {of.map((line) => (
        <JobLineRow
          key={line.job.id}
          line={line}
          yours={yours}
          shown={line.job.id === shownId}
          busy={busy}
          onRemove={line.asks === 'hidden' ? null : () => void remove(line.job)}
        />
      ))}
    </ul>
  )
  const group = (title: string, of: readonly JobLine[], yours = false) =>
    of.length > 0 ? (
      <section aria-label={title}>
        <h2 className="mb-1 font-sans text-sm font-bold text-muted lg:px-3">
          {title}
        </h2>
        {rows(of, yours)}
      </section>
    ) : null

  return (
    <div
      className={`mx-auto flex w-full flex-col gap-6 ${none ? 'max-w-xl' : 'max-w-6xl'}`}
    >
      {list ? (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
          <h1 className="font-display text-[28px] leading-tight font-bold text-ink">
            My jobs
          </h1>
          {sum.applied > 0 ? (
            <p className="text-ink">
              <strong>{sum.applied}</strong> applied
              {sum.interviews > 0 ? (
                <>
                  {' · '}
                  <strong>{sum.interviews}</strong>{' '}
                  {sum.interviews === 1 ? 'interview' : 'interviews'}
                </>
              ) : null}
            </p>
          ) : null}
        </div>
      ) : (
        <Link
          to="/jobs"
          search={{}}
          resetScroll={false}
          className={`${BTN} self-start`}
        >
          Back to my jobs
        </Link>
      )}
      {/* Stays in view, so Undo is there after removing a job far down. */}
      <div className="sticky top-2 z-10 [&:has(>:empty)]:hidden">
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
      </div>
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
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          {list ? (
            <div className="flex min-w-0 flex-col gap-6">
              {group('Your turn', groups.turn, true)}
              {group('We are writing the CV', groups.writing)}
              {group('Waiting for them', groups.waiting)}
              {groups.finished.length > 0 ? (
                <details
                  open={groups.finished.some((l) => l.job.id === shownId)}
                >
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-muted lg:px-3">
                    Finished ({groups.finished.length})
                  </summary>
                  {rows(groups.finished)}
                </details>
              ) : null}
              {me.data?.ok && mayUseApplyQueue(me.data.me) ? (
                <ApplyQueueCard />
              ) : null}
            </div>
          ) : null}
          {shown ? (
            <div className="min-w-0">
              <JobPanel
                key={shown.job.id}
                line={shown}
                busy={busy}
                heading={heading}
                answer={(change, said, back) => {
                  void stay(shown.job.id)
                  void save(change, said, back)
                }}
                onSent={() => {
                  void stay(shown.job.id)
                  setNotice('Sent. We ask for news in a week.')
                  setUndo(putBack([shown.job]))
                }}
                onNews={(news) => void tell(shown.job, news)}
                onRestore={() => {
                  void stay(shown.job.id)
                  void restore(shown.job)
                }}
              />
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
