import { Link, createFileRoute, notFound } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { TierChip, shortDay } from '#/components/ai-training/EntryCard'
import { BTN, BTN_PRIMARY, Problem } from '#/components/cv/parts'
import { adminPagesFor } from '#/lib/admin-pages'
import {
  QUIET_DAYS,
  close,
  dueForAssessment,
  markDone,
  signedUp,
  snooze,
  todayView,
} from '#/lib/admin-today'
import { STATUS_LABELS, TIERS, dueOn } from '#/lib/ai-training'
import type { Entry, EntryInput } from '#/lib/ai-training'
import { listEntries, saveEntry } from '#/lib/ai-training-api'
import { dueFollowUps } from '#/lib/analytics-view'
import { getMe } from '#/lib/auth.functions'
import { listJobs } from '#/lib/jobs-api'
import { followUpNote } from '#/lib/tracking-view'

export const Route = createFileRoute('/_app/admin/')({
  beforeLoad: async () => {
    const result = await getMe()
    const pages = result.ok ? adminPagesFor(result.me) : []
    // For anyone who is not staff this page does not exist.
    if (pages.length === 0) throw notFound()
    const tracker = result.ok
      ? (result.me.staff?.permissions.includes('jobs.write') ?? false)
      : false
    return { pages, tracker }
  },
  head: () => ({ meta: [{ title: 'Admin | Jobmigo' }] }),
  component: AdminPage,
})

function AdminPage() {
  const { pages, tracker } = Route.useRouteContext()
  if (tracker) return <Today />
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5">
      <header>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
          Admin
        </h1>
        <p className="mt-1.5 text-sm text-faint">
          The staff pages your account can open.
        </p>
      </header>
      <ul className="grid gap-3 sm:grid-cols-2">
        {pages.map((page) => (
          <li key={page.to}>
            <Link
              to={page.to}
              className="block h-full rounded-2xl border border-border bg-surface p-5 hover:border-ink"
            >
              <span className="block font-display text-lg font-bold text-ink">
                {page.title}
              </span>
              <span className="mt-1 block text-sm text-muted">
                {page.about}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

const TRAINING = ['ai-training']
const CARD = 'rounded-2xl border border-border bg-surface p-5'

function Today() {
  const client = useQueryClient()
  // en-CA writes dates as YYYY-MM-DD, in the person's own time zone.
  const today = new Date().toLocaleDateString('en-CA')
  const training = useQuery({
    queryKey: TRAINING,
    retry: false,
    queryFn: async () => {
      const r = await listEntries()
      if (!r.ok) throw new Error(r.code)
      return r.data.entries
    },
  })
  const jobs = useQuery({
    queryKey: ['admin-today', 'saved-jobs'],
    retry: false,
    queryFn: async () => {
      const r = await listJobs('saved')
      if (!r.ok) throw new Error(r.code)
      return r.data
    },
  })
  const save = useMutation({
    mutationFn: async (input: EntryInput & { id: string }) => {
      const r = await saveEntry(input)
      if (!r.ok) throw new Error(r.code)
    },
    onSuccess: () => client.invalidateQueries({ queryKey: TRAINING }),
  })

  if (training.isPending) {
    return <div aria-busy="true" className="h-40 animate-pulse" />
  }
  if (training.isError) {
    return (
      <div className="mx-auto max-w-[1100px]">
        <Problem title="Today did not load" body="Check your connection.">
          <button
            type="button"
            className={BTN}
            onClick={() => training.refetch()}
          >
            Try again
          </button>
        </Problem>
      </div>
    )
  }

  const view = todayView(training.data, today)
  const followUps = dueFollowUps(jobs.data ?? [], new Date())
  const act = (entry: Entry, input: EntryInput) =>
    save.mutate({ ...input, id: entry.id })
  const busy = save.isPending
  const row = (entry: Entry) => (
    <TrainingRow
      key={entry.id}
      entry={entry}
      today={today}
      busy={busy}
      onDone={() => act(entry, markDone(entry, today))}
      onSnooze={
        dueForAssessment(entry)
          ? undefined
          : () => act(entry, snooze(entry, today))
      }
      onClose={() => act(entry, close(entry))}
    />
  )
  const nothingDue =
    view.late.length === 0 &&
    view.dueToday.length === 0 &&
    followUps.length === 0

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
      <header>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
          Today
        </h1>
        <p className="mt-1.5 text-sm text-faint">
          What is late, what is due, and what has gone quiet.
        </p>
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Assessments waiting" value={view.counts.assessments} />
        <Tile label="Interviews invited" value={view.counts.interviews} />
        <Tile
          label={`Quiet for ${QUIET_DAYS} days`}
          value={view.counts.quiet}
          warn={view.counts.quiet > 0}
        />
        <div className={`${CARD} flex flex-col gap-1.5`}>
          <dt className="text-xs font-bold text-faint">Open, by tier</dt>
          <dd className="flex flex-wrap gap-x-3 gap-y-1 text-sm font-bold text-ink">
            {TIERS.map((t) => (
              <span key={t}>
                {t}: {view.counts.byTier[t]}
              </span>
            ))}
            {view.counts.byTier.none > 0 ? (
              <span className="text-faint">
                No tier: {view.counts.byTier.none}
              </span>
            ) : null}
          </dd>
        </div>
      </dl>

      {save.isError ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          That did not save. Try again.
        </p>
      ) : null}

      {nothingDue ? (
        <p className={`${CARD} text-sm text-ink`}>
          Nothing is late or due today.
        </p>
      ) : null}

      <Section title="Late" count={view.late.length}>
        {view.late.map(row)}
      </Section>
      <Section title="Due today" count={view.dueToday.length}>
        {view.dueToday.map(row)}
      </Section>
      <Section title="Job follow-ups due" count={followUps.length}>
        {followUps.map((job) => (
          <li key={job.id} className={`${CARD} flex flex-col gap-1`}>
            <Link
              to="/jobs/$jobId"
              params={{ jobId: job.id }}
              className="font-bold text-ink underline-offset-2 hover:underline"
            >
              {job.company}, {job.title}
            </Link>
            <p className="text-xs font-bold text-bad-ink">
              {followUpNote(job, new Date())?.text}
            </p>
          </li>
        ))}
      </Section>
      <Section
        title="No next step"
        count={view.noNextStep.length}
        about="Started, but nothing written down to do next. Open each one and add a step."
      >
        {view.noNextStep.map(row)}
      </Section>
      <Section
        title="Gone quiet"
        count={view.quiet.length}
        about="No news for two weeks. Follow up, or close them."
      >
        {view.quiet.map(row)}
      </Section>
      <Section
        title="Sign up next"
        count={view.signUpNext.length}
        about={
          <>
            Highest tier first, leaving out any that do not take Kenya. Your{' '}
            <Link
              to="/admin/sign-up-kit"
              className="font-bold text-accent-soft-ink"
            >
              sign-up kit
            </Link>{' '}
            has the answers ready to copy.
          </>
        }
      >
        {view.signUpNext.map((e) => (
          <li key={e.id} className={`${CARD} flex flex-col gap-2`}>
            <Name entry={e} />
            <div className="flex flex-wrap gap-2">
              {e.url ? (
                <a
                  href={e.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={BTN}
                  aria-label={`Open ${e.platform} (opens in a new tab)`}
                >
                  Open
                </a>
              ) : null}
              <button
                type="button"
                className={BTN_PRIMARY}
                disabled={busy}
                onClick={() => act(e, signedUp(e, today))}
              >
                I signed up
              </button>
            </div>
          </li>
        ))}
      </Section>
      <Section title="Coming this week" count={view.thisWeek.length}>
        {view.thisWeek.map(row)}
      </Section>
    </div>
  )
}

function Tile({
  label,
  value,
  warn = false,
}: {
  label: string
  value: number
  warn?: boolean
}) {
  return (
    <div className={`${CARD} flex flex-col gap-1`}>
      <dt className="text-xs font-bold text-faint">{label}</dt>
      <dd
        className={`font-display text-[28px] font-bold ${warn ? 'text-bad-ink' : 'text-ink'}`}
      >
        {value}
      </dd>
    </div>
  )
}

function Section({
  title,
  count,
  about,
  children,
}: {
  title: string
  count: number
  about?: ReactNode
  children: ReactNode
}) {
  if (count === 0) return null
  const id = `today-${title.toLowerCase().replace(/\W+/g, '-')}`
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="font-display text-lg font-bold text-ink">
        {title} <span className="text-faint">({count})</span>
      </h2>
      {about ? <p className="text-sm text-muted">{about}</p> : null}
      <ul className="grid gap-3 md:grid-cols-2">{children}</ul>
    </section>
  )
}

function Name({ entry }: { entry: Entry }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <Link
          to="/admin/ai-training"
          search={{ edit: entry.id }}
          className="break-words font-bold text-ink underline-offset-2 hover:underline"
        >
          {entry.platform}
          {entry.role ? `, ${entry.role}` : ''}
        </Link>
        <p className="text-xs text-faint">{STATUS_LABELS[entry.status]}</p>
      </div>
      {entry.tier ? <TierChip tier={entry.tier} /> : null}
    </div>
  )
}

function TrainingRow({
  entry,
  today,
  busy,
  onDone,
  onSnooze,
  onClose,
}: {
  entry: Entry
  today: string
  busy: boolean
  onDone: () => void
  onSnooze?: () => void
  onClose: () => void
}) {
  const due = dueOn(entry)
  const assessment = dueForAssessment(entry)
  // Nothing to do or delay yet: the step has to be written first.
  const blank = due === null && entry.nextStep.trim() === ''
  return (
    <li className={`${CARD} flex flex-col gap-2`}>
      <Name entry={entry} />
      <p className="break-words text-sm text-ink">
        {assessment
          ? 'Assessment due'
          : entry.nextStep || 'Write down the next step'}
        {due ? (
          <span
            className={`font-bold ${due < today ? 'text-bad-ink' : 'text-faint'}`}
          >
            {' '}
            {due < today ? `(was due ${shortDay(due)})` : `(${shortDay(due)})`}
          </span>
        ) : null}
      </p>
      <div className="flex flex-wrap gap-2">
        {blank ? (
          <Link
            to="/admin/ai-training"
            search={{ edit: entry.id }}
            className={BTN_PRIMARY}
          >
            Add a step
          </Link>
        ) : (
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy}
            onClick={onDone}
          >
            Done
          </button>
        )}
        {onSnooze && !blank ? (
          <button
            type="button"
            className={BTN}
            disabled={busy}
            onClick={onSnooze}
          >
            In 3 days
          </button>
        ) : null}
        <button type="button" className={BTN} disabled={busy} onClick={onClose}>
          Close it
        </button>
      </div>
    </li>
  )
}
