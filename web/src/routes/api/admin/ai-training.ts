import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/ai-training')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleAiTrainingList } =
          await import('#/server/admin/ai-training')
        return handleAiTrainingList(request)
      },
      POST: async ({ request }) => {
        const { handleAiTrainingCreate } =
          await import('#/server/admin/ai-training')
        return handleAiTrainingCreate(request)
      },
      PUT: async ({ request }) => {
        const { handleAiTrainingUpdate } =
          await import('#/server/admin/ai-training')
        return handleAiTrainingUpdate(request)
      },
      DELETE: async ({ request }) => {
        const { handleAiTrainingDelete } =
          await import('#/server/admin/ai-training')
        return handleAiTrainingDelete(request)
      },
    },
  },
})
