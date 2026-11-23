import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/whatsapp/')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleWhatsapp } = await import('#/server/whatsapp/http')
        return handleWhatsapp(request)
      },
      DELETE: async ({ request }) => {
        const { handleWhatsappRemove } = await import('#/server/whatsapp/http')
        return handleWhatsappRemove(request)
      },
    },
  },
})
