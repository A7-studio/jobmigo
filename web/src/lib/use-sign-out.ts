import { useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { usePostHog } from '@posthog/react'
import { authClient } from '#/lib/auth-client'

/** Ends the session, clears what was cached for this person, and goes to sign-in. */
export function useSignOut() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const posthog = usePostHog()
  return async () => {
    await authClient.signOut()
    // Next person on this browser starts as a new anonymous visitor.
    if (posthog.__loaded) posthog.reset()
    queryClient.clear()
    await navigate({ to: '/sign-in' })
  }
}
