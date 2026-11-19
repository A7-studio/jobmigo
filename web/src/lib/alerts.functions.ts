import { createServerFn } from '@tanstack/react-start'

/** The browser's Sentry address (public by design), or empty when alerts are off. */
export const getBrowserAlertsFn = createServerFn({ method: 'GET' }).handler(
  () => ({
    dsn: process.env.SENTRY_DSN_BROWSER ?? '',
    environment: process.env.ENVIRONMENT ?? 'local',
  }),
)
