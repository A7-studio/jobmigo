import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Tile } from '#/components/discovery/job-card'
import { kindsOf, mixed } from '#/lib/home-jobs'
import type { HomeJobs } from '#/lib/home-jobs'
import { payText, plain } from '#/lib/job-card'
import { placeOf, postedLabel } from '#/lib/open-jobs'
import type { OpenJobCard } from '#/lib/open-jobs'
import { getOpenJobs } from '#/lib/open-jobs.functions'
import { BAND, H2, WRAP } from './Start'

/** Real open jobs, before anyone is asked for anything. */
export function OpenNow({ list, groups }: HomeJobs) {
  const [kind, setKind] = useState<string | null>(null)
  const chosen = useQuery({
    queryKey: ['home-jobs', kind],
    enabled: kind !== null,
    queryFn: () => getOpenJobs({ data: { group: kind ?? undefined } }),
    staleTime: 5 * 60_000,
    retry: false,
  })
  const jobs = mixed(kind === null ? list.jobs : (chosen.data?.jobs ?? []))
  const kinds = kindsOf(groups)
  const chip = (on: boolean) =>
    `min-h-11 rounded-full border px-4 font-semibold transition-colors ${
      on
        ? 'border-ink bg-ink text-bg'
        : 'border-border-strong text-ink hover:bg-surface-sunken'
    }`
  return (
    <section
      id="jobs"
      aria-labelledby="jobs-h"
      className={`${BAND} py-14 md:py-20`}
    >
      <div className={WRAP}>
        <h2 id="jobs-h" className={H2}>
          Jobs open now
        </h2>
        <p className="mt-3 max-w-xl text-lg text-body">
          {list.total >= 100
            ? `${list.total.toLocaleString('en')} open jobs, read every day from companies’ own pages. `
            : 'Read every day from companies’ own pages. '}
          Press one to see how you fit it.
        </p>
        {kinds.length > 0 ? (
          <div
            role="group"
            aria-label="Kind of job"
            className="mt-6 flex flex-wrap gap-2"
          >
            <button
              type="button"
              aria-pressed={kind === null}
              className={chip(kind === null)}
              onClick={() => setKind(null)}
            >
              All
            </button>
            {kinds.map((k) => (
              <button
                key={k.slug}
                type="button"
                aria-pressed={kind === k.slug}
                className={chip(kind === k.slug)}
                onClick={() => setKind(k.slug)}
              >
                {k.label}
              </button>
            ))}
          </div>
        ) : null}
        <div aria-busy={kind !== null && chosen.isPending} className="mt-5">
          {kind !== null && chosen.isPending ? (
            <div
              role="status"
              aria-label="Loading jobs"
              className="grid gap-4 lg:grid-cols-2"
            >
              <div className="shimmer h-52 rounded-2xl" />
              <div className="shimmer h-52 rounded-2xl max-lg:hidden" />
            </div>
          ) : jobs.length > 0 ? (
            <ul className="grid gap-4 lg:grid-cols-2">
              {jobs.map((job) => (
                <li key={job.key} className="min-w-0">
                  <Card job={job} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body">
              We could not load these just now. All open jobs are on the next
              page.
            </p>
          )}
        </div>
        <Link
          to="/open-jobs"
          className="mt-5 inline-flex min-h-11 items-center font-bold text-accent-strong hover:underline"
        >
          See all open jobs
        </Link>
      </div>
    </section>
  )
}

function Card({ job }: { job: OpenJobCard }) {
  const company = plain(job.company)
  return (
    <Link
      to="/job/$slug"
      params={{ slug: job.slug }}
      className="flex h-full flex-col gap-3.5 rounded-2xl border border-border bg-bg p-4 transition-colors hover:border-accent-strong sm:p-5"
    >
      <span className="flex gap-3.5">
        <Tile company={company} />
        <span className="min-w-0 break-words">
          <span className="block font-display text-xl leading-snug font-semibold text-ink">
            {plain(job.title)}
          </span>
          <span className="text-[15px] text-muted">{company}</span>
        </span>
      </span>
      <span className="flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-body">
        {job.salary ? (
          <strong className="text-ink">{payText(job.salary)}</strong>
        ) : null}
        <span>{plain(placeOf(job))}</span>
        <span>{postedLabel(job.postedAt)}</span>
      </span>
      {job.summary ? (
        <span className="line-clamp-2 text-[15px] text-body">
          {plain(job.summary)}
        </span>
      ) : null}
      <span className="mt-auto border-t border-border pt-3 text-[15px] font-bold text-accent-strong">
        See if I fit
      </span>
    </Link>
  )
}
