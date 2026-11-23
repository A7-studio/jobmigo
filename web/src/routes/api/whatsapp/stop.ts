import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/whatsapp/stop')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleWhatsappStop } = await import('#/server/whatsapp/http')
        return handleWhatsappStop(request)
      },
    },
  },
})
