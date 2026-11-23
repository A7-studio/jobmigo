import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/whatsapp/number')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleWhatsappNumber } = await import('#/server/whatsapp/http')
        return handleWhatsappNumber(request)
      },
    },
  },
})
