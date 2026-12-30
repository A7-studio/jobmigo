import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/ai-training-import')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleAiTrainingImport } =
          await import('#/server/admin/ai-training')
        return handleAiTrainingImport(request)
      },
    },
  },
})
