import { createFileRoute } from '@tanstack/react-router'
import { AuthForm } from '#/components/AuthForm'
import { getAuthConfig } from '#/lib/auth.functions'

export const Route = createFileRoute('/sign-in')({
  // Google sends people back here with ?error= when it could not sign them in.
  validateSearch: (search: Record<string, unknown>): { error?: string } =>
    typeof search.error === 'string'
      ? { error: search.error.slice(0, 60) }
      : {},
  loader: () => getAuthConfig(),
  component: Page,
})

function Page() {
  const { google } = Route.useLoaderData()
  const { error } = Route.useSearch()
  return <AuthForm mode="sign-in" google={google} googleError={error} />
}
