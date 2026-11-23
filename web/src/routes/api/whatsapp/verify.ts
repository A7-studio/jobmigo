import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/whatsapp/verify')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleWhatsappVerify } = await import('#/server/whatsapp/http')
        return handleWhatsappVerify(request)
      },
    },
  },
})
