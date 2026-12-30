import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/sign-up-kit')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleSignUpKitGet } =
          await import('#/server/admin/sign-up-kit')
        return handleSignUpKitGet(request)
      },
      PUT: async ({ request }) => {
        const { handleSignUpKitSave } =
          await import('#/server/admin/sign-up-kit')
        return handleSignUpKitSave(request)
      },
    },
  },
})
