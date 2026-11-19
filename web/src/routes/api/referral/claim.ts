import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/referral/claim')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleClaim } = await import('#/server/referrals')
        return handleClaim(request)
      },
    },
  },
})
