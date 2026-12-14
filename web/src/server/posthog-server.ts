import { PostHog } from 'posthog-node'

let posthogClient: PostHog | null = null
let hasWarnedMissingToken = false

/**
 * Shared server-side PostHog client (one per process). Returns null when the
 * project token is not configured so callers can skip capture.
 */
export function getPostHogClient(): PostHog | null {
  const rawToken =
    process.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN ??
    import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN
  const token =
    typeof rawToken === 'string' && rawToken.trim()
      ? rawToken.trim()
      : undefined

  if (!token) {
    if (process.env.NODE_ENV !== 'production' && !hasWarnedMissingToken) {
      hasWarnedMissingToken = true
      console.warn(
        'VITE_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_PUBLIC_POSTHOG_PROJECT_TOKEN is configured',
      )
    }
    return null
  }

  if (!posthogClient) {
    posthogClient = new PostHog(token, {
      host:
        process.env.VITE_PUBLIC_POSTHOG_HOST ||
        import.meta.env.VITE_PUBLIC_POSTHOG_HOST ||
        undefined,
      flushAt: 1,
      flushInterval: 0,
      enableExceptionAutocapture: true,
      // Only lines sent through `client.logger` (see ./posthog-logs.ts) are exported.
      logs: {
        serviceName: 'jobmigo-web',
        environment: process.env.NODE_ENV,
        flushIntervalMs: 5000,
      },
    })
    // Drain buffered logs when the process winds down on its own; bounded wait.
    const client = posthogClient
    process.once('beforeExit', () => {
      void client.shutdown(3000).catch(() => {})
    })
  }
  return posthogClient
}
