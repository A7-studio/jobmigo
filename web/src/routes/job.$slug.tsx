import {
  Link,
  createFileRoute,
  notFound,
  redirect,
} from '@tanstack/react-router'
import {
  FitCall,
  GroupLinks,
  JobCards,
  OpenJobsShell,
} from '#/components/open-jobs/parts'
import { getOpenJob } from '#/lib/open-jobs.functions'
import {
  jobPath,
  jobPostingJsonLd,
  keyOfSlug,
  placeOf,
  postedLabel,
} from '#/lib/open-jobs'
import { NOINDEX, pageHead } from '#/lib/seo'
import { getSiteConfig } from '#/lib/site.functions'

export const Route = createFileRoute('/job/$slug')({
  loader: async ({ params }) => {
    const key = keyOfSlug(params.slug)
    if (!key) throw notFound()
    const [site, job] = await Promise.all([
      getSiteConfig(),
      getOpenJob({ data: { key } }),
    ])
    // A changed title changes the address: send old links to the current one.
    if (job.slug !== params.slug) {
      throw redirect({
        to: '/job/$slug',
        params: { slug: job.slug },
        statusCode: 301,
      })
    }
    return { ...site, job }
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {}
    const { job, publicUrl } = loaderData
    const head = pageHead({
      title: `${job.title} at ${job.company}${job.closedAt ? ' (closed)' : ''} | Jobmigo`,
      description:
        `${job.title} at ${job.company}, ${placeOf(job)}. ${job.summary}`.slice(
          0,
          300,
        ),
      path: jobPath(job.slug),
      publicUrl,
    })
    const markup = jobPostingJsonLd(job, publicUrl)
    return {
      ...head,
      meta: job.closedAt ? [...head.meta, NOINDEX] : head.meta,
      scripts: markup
        ? [{ type: 'application/ld+json', children: markup }]
        : [],
    }
  },
  component: JobPage,
  notFoundComponent: GoneJob,
})

function JobPage() {
  const { contactEmail, job } = Route.useLoaderData()
  const posted = postedLabel(job.postedAt ?? job.firstSeenAt)
  const closed = Boolean(job.closedAt)
  return (
    <OpenJobsShell contactEmail={contactEmail}>
      <Link
        to="/open-jobs"
        className="inline-flex min-h-11 items-center self-start text-sm font-bold text-accent-strong hover:underline"
      >
        All open jobs
      </Link>
      {closed ? (
        <div
          role="status"
          className="rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn-ink"
        >
          <p className="font-bold">This job has closed</p>
          <p>
            The company no longer lists it.
            {job.similar.length ? ' Similar open jobs are below.' : null}
          </p>
          {job.similar.length ? null : (
            <Link
              to="/open-jobs"
              className="mt-1 inline-flex min-h-11 items-center font-bold underline"
            >
              See open jobs
            </Link>
          )}
        </div>
      ) : null}
      <div>
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-ink">
          {job.title}
        </h1>
        <p className="mt-2 text-body">
          <span className="font-bold">{job.company}</span>
          {' · '}
          {[placeOf(job), job.salary, posted].filter(Boolean).join(' · ')}
        </p>
      </div>
      {!closed ? (
        <div className="flex flex-wrap gap-3">
          <a
            href={job.url}
            target="_blank"
            rel="nofollow noopener"
            className="inline-flex min-h-12 items-center rounded-full bg-accent-strong px-6 text-base font-bold text-on-fill hover:bg-accent-strong-hover"
          >
            Apply on {job.company}’s site
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <Link
            to="/try"
            className="inline-flex min-h-12 items-center rounded-full border border-border-strong px-6 text-base font-bold text-ink hover:bg-surface-muted"
          >
            Check your fit with your CV
          </Link>
        </div>
      ) : null}
      {job.description.length ? (
        <section aria-labelledby="about" className="flex flex-col gap-2">
          <h2 id="about" className="text-xl font-semibold text-ink">
            About the job
          </h2>
          <p className="text-xs text-muted">
            From the company’s job page, shown as plain text.
          </p>
          <div className="flex flex-col gap-2 text-body">
            {job.description.map((part, n) =>
              part.startsWith('\u2022 ') ? (
                <p key={n} className="pl-4 -indent-3">
                  {part}
                </p>
              ) : (
                <p key={n}>{part}</p>
              ),
            )}
          </div>
        </section>
      ) : null}
      {!closed ? <FitCall /> : null}
      {job.similar.length ? (
        <section aria-labelledby="similar" className="flex flex-col gap-3">
          <h2 id="similar" className="text-xl font-semibold text-ink">
            Similar open jobs
          </h2>
          <JobCards jobs={job.similar} />
        </section>
      ) : null}
      <GroupLinks groups={job.groups} label="More jobs like this" />
    </OpenJobsShell>
  )
}

function GoneJob() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 px-4">
      <h1 className="font-display text-3xl font-extrabold text-ink">
        This job is no longer listed
      </h1>
      <p className="text-body">
        It has closed or was never here. Open jobs are read every day.
      </p>
      <Link
        to="/open-jobs"
        className="inline-flex min-h-12 items-center self-start rounded-full bg-accent-strong px-6 text-base font-bold text-on-fill"
      >
        See open jobs
      </Link>
    </main>
  )
}
