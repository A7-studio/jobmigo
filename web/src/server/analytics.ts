import { logger } from './logger'

/**
 * Product events to PostHog, sent from the server, switched on by POSTHOG_KEY.
 *
 * Only the event name, the account id (a random id, never the email) and a few plain
 * properties are sent. No cookies, no page tracking, no person profiles, and nothing a
 * person typed. Sending never blocks or breaks the request.
 */
export type Event =
  | 'signed_up'
  | 'guest_started'
  | 'cv_uploaded'
  | 'fit_checked'
  | 'kit_written'
  | 'pass_bought'
  | 'extension_connected'
  | 'form_filled'

type Props = Record<string, string | number | boolean>
type FetchLike = (input: string, init: RequestInit) => Promise<Response>

export function eventBody(
  key: string,
  userId: string,
  event: Event,
  props: Props = {},
  now: Date = new Date(),
) {
  return {
    api_key: key,
    event,
    distinct_id: userId,
    timestamp: now.toISOString(),
    properties: {
      ...props,
      $process_person_profile: false,
      $lib: 'jobmigo-server',
    },
  }
}

export function track(
  userId: string,
  event: Event,
  props: Props = {},
  env: Record<string, string | undefined> = process.env,
  fetchFn: FetchLike = fetch,
): void {
  const key = env.POSTHOG_KEY
  if (!key || env.VITEST) return
  const host = (env.POSTHOG_HOST ?? 'https://eu.i.posthog.com').replace(
    /\/$/,
    '',
  )
  void fetchFn(`${host}/i/v0/e/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(eventBody(key, userId, event, props)),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {
    logger.warn('analytics event not sent', { event })
  })
}
