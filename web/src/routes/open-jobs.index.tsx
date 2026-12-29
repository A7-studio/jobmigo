import { createFileRoute } from '@tanstack/react-router'
import {
  GroupLinks,
  JobCards,
  OpenJobsShell,
  Pages,
} from '#/components/open-jobs/parts'
import { getOpenGroups, getOpenJobs } from '#/lib/open-jobs.functions'
import { NOINDEX, pageHead } from '#/lib/seo'
import { getSiteConfig } from '#/lib/site.functions'

const TITLE = 'Open jobs: remote and in Kenya | Jobmigo'
const DESCRIPTION =
  'Open jobs read every day from companies’ own job pages: remote roles and jobs in Kenya. Apply on the company’s site, and check how well you fit first.'

export const Route = createFileRoute('/open-jobs/')({
  validateSearch: (search: Record<string, unknown>): { page?: number } => {
    const page = Number(search.page)
    return Number.isInteger(page) && page > 1 && page <= 200 ? { page } : {}
  },
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: async ({ deps }) => {
    const [site, list, groups] = await Promise.all([
      getSiteConfig(),
      getOpenJobs({ data: { page: deps.page } }),
      getOpenGroups(),
    ])
    return { ...site, list, groups }
  },
  head: ({ loaderData }) => {
    const page = loaderData?.list.page ?? 1
    const head = pageHead({
      title: page > 1 ? `${TITLE} (page ${page})` : TITLE,
      description: DESCRIPTION,
      path: page > 1 ? `/open-jobs?page=${page}` : '/open-jobs',
      publicUrl: loaderData?.publicUrl,
    })
    // An empty list is not worth a search result yet.
    return loaderData?.list.total
      ? head
      : { ...head, meta: [...head.meta, NOINDEX] }
  },
  component: OpenJobsPage,
})

function OpenJobsPage() {
  const { contactEmail, list, groups } = Route.useLoaderData()
  return (
    <OpenJobsShell contactEmail={contactEmail}>
      <div>
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-ink">
          Open jobs
        </h1>
        <p className="mt-2 text-body">
          {list.total.toLocaleString('en')} open jobs, read every day from
          companies’ own job pages. You apply on the company’s site. Jobmigo
          never charges you to apply.
        </p>
      </div>
      <GroupLinks groups={groups} />
      <section aria-labelledby="newest" className="flex flex-col gap-3">
        <h2 id="newest" className="text-sm font-bold text-ink">
          Newest first
        </h2>
        {list.jobs.length ? (
          <JobCards jobs={list.jobs} />
        ) : (
          <p className="text-sm text-muted">
            No open jobs right now. The list is read again every day.
          </p>
        )}
      </section>
      <Pages
        page={list.page}
        total={list.total}
        perPage={list.perPage}
        href={(page) => ({ search: page > 1 ? { page } : {} })}
      />
    </OpenJobsShell>
  )
}
