import { createFileRoute, redirect } from '@tanstack/react-router'

/** The old Settings address. Everything in it is on Me. */
export const Route = createFileRoute('/_app/settings')({
  beforeLoad: () => {
    throw redirect({ to: '/me', replace: true })
  },
})
