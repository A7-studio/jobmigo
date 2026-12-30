import { createFileRoute } from '@tanstack/react-router'
import { TodayMatches } from '#/components/discovery/today-matches'
import { TodayQueue } from '#/components/discovery/today-queue'

export const Route = createFileRoute('/_app/find')({
  head: () => ({ meta: [{ title: 'Find jobs | Jobmigo' }] }),
  component: Find,
})

function Find() {
  return (
    <div className="w-full">
      <h1 className="text-3xl font-semibold">Find jobs</h1>
      <TodayQueue />
      <TodayMatches />
    </div>
  )
}
