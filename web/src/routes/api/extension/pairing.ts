import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/extension/pairing')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handlePairing } = await import('#/server/extension/http')
        return handlePairing(request)
      },
    },
  },
})
