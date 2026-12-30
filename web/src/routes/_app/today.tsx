import { useEffect } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { TodayCards } from '#/components/discovery/today-cards'
import { TodayQueue } from '#/components/discovery/today-queue'
import { useMe } from '#/lib/useMe'

export const Route = createFileRoute('/_app/today')({
  head: () => ({ meta: [{ title: 'Today | Jobmigo' }] }),
  // `job`: the one picked under My jobs, asked about first.
  validateSearch: (search: Record<string, unknown>): { job?: string } =>
    typeof search.job === 'string' ? { job: search.job } : {},
  component: Today,
})

function Today() {
  const { user } = Route.useRouteContext()
  const { job } = Route.useSearch()
  const guest = user.isAnonymous === true
  const me = useMe()
  const navigate = useNavigate()
  const unauthorized = me.data?.ok === false && me.data.code === 'unauthorized'
  useEffect(() => {
    if (unauthorized) void navigate({ to: '/sign-in' })
  }, [unauthorized, navigate])

  if (me.isPending || unauthorized) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading Today"
        className="max-w-xl animate-pulse"
      >
        <div className="h-9 w-2/3 rounded-md bg-surface-sunken" />
        <div className="mt-4 h-24 rounded-xl bg-surface-sunken" />
      </div>
    )
  }

  const result = me.data

  if (me.isError || !result?.ok) {
    const failure =
      result?.ok === false ? result.message : 'Could not reach the server.'
    return (
      <div
        role="alert"
        className="max-w-xl rounded-xl border border-border bg-surface p-6"
      >
        <h1 className="text-xl font-semibold">We could not load Today</h1>
        <p className="mt-1 text-muted">{failure}</p>
        <button
          type="button"
          onClick={() => void me.refetch()}
          disabled={me.isFetching}
          className="mt-4 min-h-11 rounded-full bg-accent-strong px-4 font-bold text-on-fill hover:bg-accent-strong-hover disabled:opacity-70"
        >
          {me.isFetching ? 'Retrying…' : 'Retry'}
        </button>
      </div>
    )
  }

  return (
    <div className="w-full">
      <h1 className="sr-only">Today</h1>
      <TodayCards first={job} />
      {guest ? <TodayQueue /> : null}
    </div>
  )
}
