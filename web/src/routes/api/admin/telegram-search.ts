import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/telegram-search')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleTelegramSearch } = await import('#/server/admin/http')
        return handleTelegramSearch(request)
      },
    },
  },
})
