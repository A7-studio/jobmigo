import { Link, createFileRoute } from '@tanstack/react-router'
import {
  FitCall,
  GroupLinks,
  JobCards,
  OpenJobsShell,
  Pages,
} from '#/components/open-jobs/parts'
import { getOpenGroups, getOpenJobs } from '#/lib/open-jobs.functions'
import { groupPath } from '#/lib/open-jobs'
import { pageHead } from '#/lib/seo'
import { getSiteConfig } from '#/lib/site.functions'

export const Route = createFileRoute('/open-jobs/$group')({
  validateSearch: (search: Record<string, unknown>): { page?: number } => {
    const page = Number(search.page)
    return Number.isInteger(page) && page > 1 && page <= 200 ? { page } : {}
  },
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: async ({ params, deps }) => {
    const [site, list, groups] = await Promise.all([
      getSiteConfig(),
      getOpenJobs({ data: { group: params.group, page: deps.page } }),
      getOpenGroups(),
    ])
    return { ...site, list, groups }
  },
  head: ({ loaderData, params }) => {
    const group = loaderData?.list.group
    const page = loaderData?.list.page ?? 1
    const title = `${group?.title ?? 'Open jobs'}${page > 1 ? ` (page ${page})` : ''} | Jobmigo`
    const path = groupPath(params.group)
    return pageHead({
      title,
      description:
        `${group?.count ?? ''} open jobs. ${group?.blurb ?? ''} Updated daily. Apply on the company’s own site.`.trim(),
      path: page > 1 ? `${path}?page=${page}` : path,
      publicUrl: loaderData?.publicUrl,
    })
  },
  component: GroupPage,
})

function GroupPage() {
  const { contactEmail, list, groups } = Route.useLoaderData()
  const group = list.group
  return (
    <OpenJobsShell contactEmail={contactEmail}>
      <Link
        to="/open-jobs"
        className="inline-flex min-h-11 items-center self-start text-sm font-bold text-accent-strong hover:underline"
      >
        All open jobs
      </Link>
      <div>
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-ink">
          {group?.title}
        </h1>
        <p className="mt-2 text-body">
          {group?.count.toLocaleString('en')} open jobs. {group?.blurb} Read
          every day; closed jobs drop off.
        </p>
      </div>
      <JobCards jobs={list.jobs} />
      <Pages
        page={list.page}
        total={list.total}
        perPage={list.perPage}
        href={(page) => ({ search: page > 1 ? { page } : {} })}
      />
      <FitCall />
      <GroupLinks
        groups={groups.filter((g) => g.slug !== group?.slug)}
        label="Other kinds of job"
      />
    </OpenJobsShell>
  )
}
