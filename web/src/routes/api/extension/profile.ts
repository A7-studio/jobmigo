import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/extension/profile')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleProfile } = await import('#/server/extension/http')
        return handleProfile(request)
      },
    },
  },
})
