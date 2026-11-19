import { useEffect } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { TodayMatches } from '#/components/discovery/today-matches'
import { TodayQueue } from '#/components/discovery/today-queue'
import { useMe } from '#/lib/useMe'

export const Route = createFileRoute('/_app/today')({
  head: () => ({ meta: [{ title: 'Today | Jobmigo' }] }),
  component: Today,
})

function Today() {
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

  const name = result.me.displayName ?? result.me.email

  return (
    <div className="w-full">
      <h1 className="text-3xl font-semibold">Hi, {name}</h1>
      <TodayQueue />
      <TodayMatches />
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">Your CV</h2>
          <p className="text-sm text-muted">
            Upload it, or check on the profile draft Migo made from it.
          </p>
        </div>
        <Link
          to="/onboarding"
          className="inline-flex min-h-10 items-center rounded-full border border-border-strong px-4 text-sm font-bold text-ink hover:bg-surface-muted"
        >
          Open CV page
        </Link>
      </div>
    </div>
  )
}
