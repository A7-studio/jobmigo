import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/extension/resume')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleResume } = await import('#/server/extension/http')
        return handleResume(request)
      },
    },
  },
})
