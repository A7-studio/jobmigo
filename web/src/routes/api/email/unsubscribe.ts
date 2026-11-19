import { createFileRoute } from '@tanstack/react-router'

/** One-click unsubscribe (RFC 8058): mail apps POST to the List-Unsubscribe address. */
export const Route = createFileRoute('/api/email/unsubscribe')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { unsubscribe } = await import('#/server/lifecycle')
        const token = new URL(request.url).searchParams.get('token') ?? ''
        const result = await unsubscribe(token)
        return new Response(null, { status: result === 'done' ? 204 : 400 })
      },
    },
  },
})
