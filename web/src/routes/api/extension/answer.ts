import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/extension/answer')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleAnswer } = await import('#/server/extension/http')
        return handleAnswer(request)
      },
    },
  },
})
