import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { ApplyQueueCard } from '#/components/apply/apply-queue-card'
import { TodayCards } from '#/components/discovery/today-cards'
import { TodayQueue } from '#/components/discovery/today-queue'
import { mayUseApplyQueue } from '#/lib/apply-queue'
import { listCvs } from '#/lib/cv-api'
import { useMe } from '#/lib/useMe'
import { greetingName } from '#/lib/auth-copy'

export const Route = createFileRoute('/_app/today')({
  head: () => ({ meta: [{ title: 'Today | Jobmigo' }] }),
  component: Today,
})

function Today() {
  const { user } = Route.useRouteContext()
  const guest = user.isAnonymous === true
  const me = useMe()
  const navigate = useNavigate()
  const unauthorized = me.data?.ok === false && me.data.code === 'unauthorized'
  // A guest is asked for a CV only until they have one. Same key and shape as /onboarding.
  const cvs = useQuery({
    queryKey: ['cvs'],
    queryFn: async () => {
      const result = await listCvs()
      if (!result.ok) throw new Error(result.code)
      return result.data.items
    },
    enabled: guest,
  })
  const askForCv = cvs.isError || (cvs.isSuccess && cvs.data.length === 0)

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

  const name = greetingName(
    guest ? null : (result.me.displayName ?? result.me.email),
  )

  return (
    <div className="w-full">
      <h1 className="text-3xl font-semibold">
        {name ? `Hi, ${name}` : 'Welcome to Jobmigo'}
      </h1>
      {guest && askForCv ? <GuestStart /> : null}
      {mayUseApplyQueue(result.me) ? <ApplyQueueCard /> : null}
      {/* A guest has no daily list: pasting a link is their main thing to do. */}
      {guest ? null : <TodayCards />}
      <TodayQueue />
      {guest ? null : (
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
      )}
    </div>
  )
}

/** A guest's first step: everything else is checked against their CV. */
function GuestStart() {
  return (
    <section
      aria-labelledby="guest-start"
      className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent-strong/40 bg-surface p-5"
    >
      <div className="min-w-0 flex-1">
        <h2
          id="guest-start"
          className="font-display text-xl font-bold tracking-tight text-ink"
        >
          Start with your CV
        </h2>
        <p className="mt-1 text-sm text-muted">
          We read it once, show you what we found, and check each job against
          it.
        </p>
      </div>
      <Link
        to="/onboarding"
        className="inline-flex min-h-11 items-center rounded-full bg-accent-strong px-5 font-bold text-on-fill hover:bg-accent-strong-hover"
      >
        Add my CV
      </Link>
    </section>
  )
}
