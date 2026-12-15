import { createFileRoute } from '@tanstack/react-router'
import { AuthForm } from '#/components/AuthForm'
import { getAuthConfig } from '#/lib/auth.functions'
import { safeNext } from '#/lib/auth-copy'

export const Route = createFileRoute('/sign-up')({
  // Google sends people back here with ?error= when it could not sign them in.
  // `next`: the page to return to afterwards, such as the pass someone picked.
  validateSearch: (
    search: Record<string, unknown>,
  ): { error?: string; next?: string } => {
    const next = safeNext(search.next)
    return {
      ...(typeof search.error === 'string'
        ? { error: search.error.slice(0, 60) }
        : {}),
      ...(next ? { next } : {}),
    }
  },
  loader: () => getAuthConfig(),
  head: () => ({
    meta: [
      { title: 'Create your free account | Jobmigo' },
      {
        name: 'description',
        content:
          'Create a free Jobmigo account to find jobs you fit in Kenya, across Africa and remote, and get a CV and cover letter for each one.',
      },
    ],
  }),
  component: Page,
})

function Page() {
  const { google } = Route.useLoaderData()
  const { error, next } = Route.useSearch()
  return (
    <AuthForm
      key="sign-up"
      mode="sign-up"
      google={google}
      googleError={error}
      next={next}
    />
  )
}
