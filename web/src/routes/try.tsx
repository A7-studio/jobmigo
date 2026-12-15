import { useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { LANDING_PATH } from '#/lib/app-nav'
import { pageHead } from '#/lib/seo'
import { getSiteConfig } from '#/lib/site.functions'
import { authClient } from '#/lib/auth-client'

export const Route = createFileRoute('/try')({
  loader: () => getSiteConfig(),
  head: ({ loaderData }) =>
    pageHead({
      title: 'Try Jobmigo free, no account needed | Jobmigo',
      description:
        'Add your CV and see how well you fit a job, with the evidence for each requirement. Free, no account needed.',
      path: '/try',
      publicUrl: loaderData?.publicUrl,
    }),
  component: Page,
})

const CAN = [
  'Add your CV and see the facts we read from it',
  'Paste a job link and see how well you fit it, with the evidence',
]
const NEEDS_AN_ACCOUNT = [
  'A CV and cover letter written for each job',
  'A daily search that finds jobs for you',
  'People to contact and messages to send',
]

function Page() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function start() {
    setBusy(true)
    setError(null)
    const result = await authClient.signIn.anonymous()
    if (result.error) {
      setBusy(false)
      setError(
        result.error.status === 429
          ? 'Too many people have tried from here just now. Try again in a while.'
          : 'We could not start. Try again in a moment.',
      )
      return
    }
    // Let the app re-read who this is, so analytics can tell the guest apart.
    await queryClient.invalidateQueries({ queryKey: ['me'] })
    await navigate({ to: LANDING_PATH })
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-6 px-4 py-10">
      <div>
        <h1 className="font-display text-4xl font-extrabold tracking-tight text-ink">
          Try Jobmigo. No account needed.
        </h1>
        <p className="mt-2 text-lg text-muted">
          Find out how well you fit a job in a few minutes. Nothing to sign up
          for.
        </p>
      </div>

      <section
        aria-labelledby="can"
        className="rounded-2xl border border-border bg-surface p-5"
      >
        <h2 id="can" className="font-display text-lg font-bold text-ink">
          You can
        </h2>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-ink">
          {CAN.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <h2 className="mt-4 font-display text-lg font-bold text-ink">
          With a free account you also get
        </h2>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-muted">
          {NEEDS_AN_ACCOUNT.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </section>

      <p className="text-sm text-muted">
        Your CV and what we read from it are kept for one day, then deleted,
        unless you create an account to keep them. Nothing is ever sent to an
        employer for you.
      </p>

      {error !== null ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          {error}
        </p>
      ) : null}
      <div>
        <button
          type="button"
          onClick={() => void start()}
          disabled={busy}
          className="inline-flex min-h-12 items-center rounded-full bg-accent-strong px-6 text-base font-bold text-on-fill hover:bg-accent-strong-hover disabled:opacity-60"
        >
          {busy ? 'Starting…' : 'Try it now'}
        </button>
      </div>
    </main>
  )
}
