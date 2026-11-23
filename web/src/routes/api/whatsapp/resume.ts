import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/whatsapp/resume')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleWhatsappResume } = await import('#/server/whatsapp/http')
        return handleWhatsappResume(request)
      },
    },
  },
})
