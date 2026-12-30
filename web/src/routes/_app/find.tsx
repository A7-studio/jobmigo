import { createFileRoute } from '@tanstack/react-router'
import { NeedsAccount } from '#/components/GuestBanner'
import { FindJobs } from '#/components/discovery/find-jobs'
import { TodayQueue } from '#/components/discovery/today-queue'

export const Route = createFileRoute('/_app/find')({
  head: () => ({ meta: [{ title: 'Find jobs | Jobmigo' }] }),
  // `job`: the one opened from the list, so Back returns to the list.
  validateSearch: (search: Record<string, unknown>): { job?: string } =>
    typeof search.job === 'string' ? { job: search.job } : {},
  component: Find,
})

function Find() {
  const { user } = Route.useRouteContext()
  const { job } = Route.useSearch()
  if (user.isAnonymous !== true) return <FindJobs look={job} />
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <h1 className="font-display text-[28px] leading-tight font-bold text-ink">
        Find jobs
      </h1>
      <TodayQueue />
      <NeedsAccount title="Jobs found for you, every day">
        A free account searches job sites for you each day and lists the jobs
        that fit what you are looking for. As a guest you can paste a job above
        and see how well you fit it.
      </NeedsAccount>
    </div>
  )
}
