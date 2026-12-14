import { getPostHogClient } from './posthog-server'

type LogAttributes = Record<string, string | number | boolean>

/**
 * Dedicated logger for PostHog Logs. Only lines written through this helper
 * leave the process; the app's own console output is not exported.
 *
 * To export existing logs too, route them through `postHogLog` (for example by
 * calling it from the shared error handler). Never pass secrets, request
 * bodies or user data in `attributes`.
 *
 * Emits and returns: records are buffered and sent in the background, and
 * flushed at shutdown, so this never waits on the PostHog host.
 */
export function postHogLog(
  level: 'info' | 'warn' | 'error',
  body: string,
  attributes: LogAttributes = {},
): void {
  // Tests and PostHog-less setups stay silent and untouched.
  if (process.env.VITEST) return
  try {
    getPostHogClient()?.logger[level](body, attributes)
  } catch {
    // Logging must never break the app's own work.
  }
}
