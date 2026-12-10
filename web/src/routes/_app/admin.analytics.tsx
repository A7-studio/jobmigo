import { useEffect, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { WeekChart } from '#/components/analytics/WeekChart'
import { BTN, Problem } from '#/components/cv/parts'
import { STATUS_LABELS } from '#/lib/ai-training'
import type { Entry } from '#/lib/ai-training'
import { listEntries } from '#/lib/ai-training-api'
import { getOutreachSummary } from '#/lib/analytics-api'
import type { OutreachSummary } from '#/lib/analytics-api'
import {
  applicationsByWeek,
  byStatus,
  dueFollowUps,
  interviewsDone,
  replyShare,
} from '#/lib/analytics-view'
import { listJobs } from '#/lib/jobs-api'
import type { Job } from '#/lib/jobs-api'
import type { Result } from '#/lib/profile-api'
import { followUpNote } from '#/lib/tracking-view'
import { useMe } from '#/lib/useMe'

export const Route = createFileRoute('/_app/admin/analytics')({
  head: () => ({ meta: [{ title: 'Analytics | Jobmigo' }] }),
  component: AnalyticsPage,
})

const CARD = 'rounded-2xl border border-border bg-surface p-5'
const HEADING = 'font-display text-lg font-bold text-ink'
const ITEM_LINK =
  'inline-flex min-h-11 items-center break-words font-bold text-accent-soft-ink underline'
const FIRST_SHOWN = 5

async function data<T>(result: Promise<Result<T>>): Promise<T> {
  const r = await result
  if (!r.ok) throw new Error(r.code)
  return r.data
}

async function loadAll() {
  const [saved, dismissed, training, outreach] = await Promise.all([
    data(listJobs('saved')),
    data(listJobs('dismissed')),
    data(listEntries()),
    data(getOutreachSummary()),
  ])
  // A dismissed job that was applied to still counts as an application.
  return {
    jobs: [...saved, ...dismissed],
    entries: training.entries,
    outreach,
  }
}

function AnalyticsPage() {
  const me = useMe()
  const navigate = useNavigate()
  const signedOut = me.data?.ok === false && me.data.code === 'unauthorized'
  const allowed =
    me.data?.ok === true &&
    (me.data.me.staff?.permissions.includes('jobs.write') ?? false)

  useEffect(() => {
    if (signedOut) void navigate({ to: '/sign-in' })
  }, [signedOut, navigate])

  if (me.isPending || signedOut) {
    return <div aria-busy="true" className="h-40 animate-pulse" />
  }
  if (!allowed) {
    return (
      <div className="mx-auto max-w-[720px]">
        <Problem
          title="This page is for staff"
          body="Your account may not see analytics."
        >
          <Link to="/settings" className={BTN}>
            Back to Settings
          </Link>
        </Problem>
      </div>
    )
  }
  return <Dashboard />
}

function Dashboard() {
  const all = useQuery({
    queryKey: ['analytics'],
    queryFn: loadAll,
    retry: false,
  })

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5">
      <header>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
          Analytics
        </h1>
        <p className="mt-1.5 text-sm text-faint">
          How your search is going, across jobs and AI training.
        </p>
      </header>
      {all.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse" />
      ) : all.isError ? (
        <Problem
          title="Your figures did not load"
          body="Check your connection."
        >
          <button type="button" className={BTN} onClick={() => all.refetch()}>
            Try again
          </button>
        </Problem>
      ) : (
        <Figures {...all.data} />
      )}
    </div>
  )
}

function Figures({
  jobs,
  entries,
  outreach,
}: {
  jobs: Job[]
  entries: Entry[]
  outreach: OutreachSummary
}) {
  const today = new Date()
  const replies = replyShare(jobs)
  const weeks = applicationsByWeek(jobs, today)
  const interviews = interviewsDone(jobs, entries)
  const due = dueFollowUps(jobs, today)
  const thisWeek = weeks.at(-1)?.count ?? 0

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile
          label="Applications"
          value={replies.applied}
          note={`${thisWeek} this week`}
        />
        <Tile
          label="Replies"
          value={replies.replied}
          note={`${replies.percent}% of applications`}
        />
        <Tile label="Interviews done" value={interviews.length} />
        <Tile label="Follow-ups due" value={due.length} />
      </dl>

      <Section id="weeks" title="Applications per week">
        <WeekChart weeks={weeks} />
      </Section>

      <Section id="due" title="Follow-ups due">
        <Rows
          empty="Nothing to chase today."
          items={due.map((job) => (
            <li key={job.id}>
              <Link
                to="/jobs/$jobId"
                params={{ jobId: job.id }}
                className={ITEM_LINK}
              >
                {job.company}, {job.title}
              </Link>
              <p className="text-xs text-faint">
                {followUpNote(job, today)?.text}
              </p>
            </li>
          ))}
        />
      </Section>

      <Section id="interviews" title="Interviews done">
        <Rows
          empty="No interviews recorded yet. Add the date in a job's Track step."
          items={interviews.map((i) => (
            <li key={i.key} className="break-words text-sm text-ink">
              {i.jobId ? (
                <Link
                  to="/jobs/$jobId"
                  params={{ jobId: i.jobId }}
                  className={ITEM_LINK}
                >
                  {i.name}
                </Link>
              ) : (
                <span className="font-bold">{i.name}</span>
              )}
              {i.day ? (
                <p className="text-xs text-faint">{shortDay(i.day)}</p>
              ) : null}
            </li>
          ))}
        />
      </Section>

      <Section id="training" title="AI training and assessments">
        {entries.length === 0 ? (
          <p className="text-sm text-muted">Nothing tracked yet.</p>
        ) : (
          <dl className="flex flex-col gap-2 text-sm">
            {byStatus(entries).map((group) => (
              <div key={group.status} className="flex flex-wrap gap-x-2">
                <dt className="font-bold text-ink">
                  {STATUS_LABELS[group.status]} ({group.entries.length})
                </dt>
                <dd className="break-words text-muted">
                  {group.entries
                    .map((e) =>
                      e.role ? `${e.platform} (${e.role})` : e.platform,
                    )
                    .join(', ')}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <Link to="/admin/ai-training" className={`${BTN} mt-3`}>
          Open the tracker
        </Link>
      </Section>

      <Section id="outreach" title="Recruiter messages">
        <p className="text-sm text-muted">
          {outreach.sent === 0
            ? 'No messages marked as sent yet. They are counted from the Outreach step of a job.'
            : `${outreach.sent} sent, ${outreach.replied} answered.`}
        </p>
      </Section>
    </>
  )
}

const shortDay = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  })

function Tile({
  label,
  value,
  note,
}: {
  label: string
  value: number
  note?: string
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <dt className="text-xs font-bold text-faint">{label}</dt>
      <dd className="mt-1 text-[28px] font-semibold text-ink">{value}</dd>
      {note ? <dd className="text-xs text-muted">{note}</dd> : null}
    </div>
  )
}

function Section({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className={CARD}>
      <h2 id={id} className={`${HEADING} mb-3`}>
        {title}
      </h2>
      {children}
    </section>
  )
}

/** A list that shows the first few and the rest on request. */
function Rows({ items, empty }: { items: ReactNode[]; empty: string }) {
  const [all, setAll] = useState(false)
  if (items.length === 0) return <p className="text-sm text-muted">{empty}</p>
  return (
    <>
      <ul className="flex flex-col gap-2">
        {all ? items : items.slice(0, FIRST_SHOWN)}
      </ul>
      {items.length > FIRST_SHOWN ? (
        <button
          type="button"
          aria-expanded={all}
          className={`${BTN} mt-3`}
          onClick={() => setAll(!all)}
        >
          {all ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      ) : null}
    </>
  )
}
