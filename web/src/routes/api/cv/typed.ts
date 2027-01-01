import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/cv/typed')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleTyped } = await import('#/server/cv/http')
        return handleTyped(request)
      },
    },
  },
})
