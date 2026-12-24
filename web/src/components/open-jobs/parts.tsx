import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { PolicyLinks } from '#/components/LegalPage'
import { placeOf, postedLabel } from '#/lib/open-jobs'
import type { OpenGroup, OpenJobCard } from '#/lib/open-jobs'

const NAV_LINK =
  'inline-flex min-h-11 items-center text-sm font-bold text-ink hover:text-accent-strong'

/** The frame of every public job page: wordmark, a few links, the policies. */
export function OpenJobsShell({
  contactEmail,
  children,
}: {
  contactEmail: string
  children: ReactNode
}) {
  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col gap-8 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/" className="font-display text-2xl font-semibold text-ink">
          job<span className="text-accent-strong">migo</span>
        </Link>
        <nav aria-label="Site" className="flex flex-wrap items-center gap-x-5">
          <Link to="/open-jobs" className={NAV_LINK}>
            Open jobs
          </Link>
          <Link to="/pricing" className={NAV_LINK}>
            Pricing
          </Link>
          <Link
            to="/try"
            className="inline-flex min-h-11 items-center rounded-full bg-accent-strong px-4 text-sm font-bold text-on-fill hover:bg-accent-strong-hover"
          >
            Try it free
          </Link>
        </nav>
      </header>
      <main className="flex flex-col gap-6">{children}</main>
      <PolicyLinks contactEmail={contactEmail} />
    </div>
  )
}

export function JobCardItem({ job }: { job: OpenJobCard }) {
  const posted = postedLabel(job.postedAt)
  return (
    <li className="rounded-xl border border-border bg-surface p-4">
      <h3 className="font-display text-base font-bold text-ink">
        <Link
          to="/job/$slug"
          params={{ slug: job.slug }}
          className="hover:text-accent-strong hover:underline"
        >
          {job.title}
        </Link>
      </h3>
      <p className="mt-0.5 text-sm text-muted">
        {[job.company, placeOf(job), job.salary, posted]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {job.summary ? (
        <p className="mt-2 line-clamp-2 text-sm text-body">{job.summary}</p>
      ) : null}
    </li>
  )
}

export function JobCards({ jobs }: { jobs: OpenJobCard[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {jobs.map((job) => (
        <JobCardItem key={job.key} job={job} />
      ))}
    </ul>
  )
}

export function GroupLinks({
  groups,
  label = 'Browse by kind of job',
}: {
  groups: OpenGroup[]
  label?: string
}) {
  if (groups.length === 0) return null
  return (
    <nav aria-label={label} className="flex flex-col gap-2">
      <h2 className="text-sm font-bold text-ink">{label}</h2>
      <ul className="flex flex-wrap gap-2">
        {groups.map((g) => (
          <li key={g.slug}>
            <Link
              to="/open-jobs/$group"
              params={{ group: g.slug }}
              className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-sm text-ink hover:border-border-strong"
            >
              {g.title} <span className="ml-1.5 text-muted">{g.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** Earlier and later pages of a list, as plain links search engines can follow. */
export function Pages({
  page,
  total,
  perPage,
  href,
}: {
  page: number
  total: number
  perPage: number
  href: (page: number) => { search: { page?: number } }
}) {
  const last = Math.max(1, Math.ceil(total / perPage))
  if (last === 1) return null
  const link =
    'inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-bold text-ink hover:border-border-strong'
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link to="." {...href(page - 1)} className={link}>
          Newer jobs
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted">
        Page {page} of {last}
      </span>
      {page < last ? (
        <Link to="." {...href(page + 1)} className={link}>
          Older jobs
        </Link>
      ) : (
        <span />
      )}
    </nav>
  )
}

/** Why a person would sign up: the fit check and a CV for this job. */
export function FitCall() {
  return (
    <aside className="flex flex-col gap-3 rounded-xl bg-surface-muted p-5">
      <h2 className="font-display text-lg font-bold text-ink">
        See how well you fit, before you apply
      </h2>
      <p className="text-sm text-body">
        Add your CV and Jobmigo shows, requirement by requirement, where you fit
        this job and where you fall short. With a pass it writes a CV and cover
        letter for it from facts you confirmed.
      </p>
      <Link
        to="/try"
        className="inline-flex min-h-12 items-center self-start rounded-full bg-accent-strong px-6 text-base font-bold text-on-fill hover:bg-accent-strong-hover"
      >
        Check your fit with your CV
      </Link>
    </aside>
  )
}
