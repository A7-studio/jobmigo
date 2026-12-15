import { createFileRoute } from '@tanstack/react-router'
import { AuthForm } from '#/components/AuthForm'
import { getAuthConfig } from '#/lib/auth.functions'
import { safeNext } from '#/lib/auth-copy'
import { NOINDEX } from '#/lib/seo'

export const Route = createFileRoute('/sign-in')({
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
  head: () => ({ meta: [{ title: 'Sign in | Jobmigo' }, NOINDEX] }),
  component: Page,
})

function Page() {
  const { google } = Route.useLoaderData()
  const { error, next } = Route.useSearch()
  return (
    <AuthForm
      key="sign-in"
      mode="sign-in"
      google={google}
      googleError={error}
      next={next}
    />
  )
}
