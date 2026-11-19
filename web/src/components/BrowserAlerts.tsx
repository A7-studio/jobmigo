import { useEffect } from 'react'
import { getBrowserAlertsFn } from '#/lib/alerts.functions'

/**
 * Crash reports from the browser, only when SENTRY_DSN_BROWSER is set. The library loads
 * after the page, so it never slows the first paint. Messages, page addresses' query
 * strings, breadcrumbs and anything about the person are removed before sending.
 */
export function BrowserAlerts() {
  useEffect(() => {
    const state = { cancelled: false }
    void (async () => {
      try {
        const { dsn, environment } = await getBrowserAlertsFn()
        if (!dsn || state.cancelled) return
        const Sentry = await import('@sentry/browser')
        Sentry.init({
          dsn,
          environment,
          sendDefaultPii: false,
          tracesSampleRate: 0,
          maxBreadcrumbs: 0,
          integrations: [],
          beforeSend(event) {
            for (const v of event.exception?.values ?? []) v.value = ''
            if (event.request) {
              event.request = { url: event.request.url?.split('?')[0] }
            }
            delete event.user
            return event
          },
        })
      } catch {
        // Alerts are a help, never a reason for the page to fail.
      }
    })()
    return () => {
      state.cancelled = true
    }
  }, [])
  return null
}
