import * as Sentry from '@sentry/node'

/**
 * Error alerts to Sentry, switched on by SENTRY_DSN. Only the error type and the stack leave
 * the server: messages, request data, headers, cookies and breadcrumbs can carry personal
 * details, so they are removed before sending.
 */
type Ev = Record<string, unknown>

export function scrub<T extends Ev>(event: T): T {
  const e = event as Ev & {
    exception?: { values?: { value?: string }[] }
    request?: Ev
    logentry?: Ev
  }
  for (const value of e.exception?.values ?? []) value.value = ''
  if (e.request) {
    const url =
      typeof e.request.url === 'string'
        ? e.request.url.split('?')[0]
        : undefined
    e.request = { method: e.request.method, url }
  }
  delete e.user
  delete e.breadcrumbs
  if (e.logentry) delete e.logentry.params
  return event
}

let on = false

export function startServerAlerts(env = process.env): void {
  if (on || !env.SENTRY_DSN || env.VITEST) return
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.ENVIRONMENT ?? 'local',
    sendDefaultPii: false,
    tracesSampleRate: 0,
    maxBreadcrumbs: 0,
    beforeSend: (event) =>
      scrub(event as unknown as Ev) as unknown as typeof event,
  })
  on = true
}

export function captureError(error: unknown): void {
  if (on) Sentry.captureException(error)
}
