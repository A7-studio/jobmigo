import { createFileRoute } from '@tanstack/react-router'
import { ResetPassword } from '#/components/PasswordReset'

export const Route = createFileRoute('/reset-password')({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === 'string' ? search.token : '',
  }),
  component: Page,
})

function Page() {
  const { token } = Route.useSearch()
  return <ResetPassword token={token} />
}
