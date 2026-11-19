import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/referral/')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleInvite } = await import('#/server/referrals')
        return handleInvite(request)
      },
    },
  },
})
