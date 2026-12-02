import { eq } from 'drizzle-orm'
import { getDb } from './db/client'
import { authUser } from './db/schema'
import { sendQuietly, signInCodeEmail } from './emails'

export const CODE_MINUTES = 10
export const CODES_PER_HOUR = 5
// For addresses that have no account yet, all together: what one hour of new sign-up
// email may cost at most. People who already have an account never wait on it.
export const CODES_PER_HOUR_ALL = 60
// The most addresses held at once; past it nothing new is counted until an hour passes.
export const MOST_ADDRESSES = 10_000
export const LONGEST_ADDRESS = 254
const HOUR_MS = 60 * 60 * 1000
const ADDRESS_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Held in memory: there is one web process, and a restart only forgets recent sends.
// Only an allowed request is stored, and the map has a hard size.
const asked = new Map<string, number[]>()
let sentAt: number[] = []
const failed = new Set<string>()

const key = (email: string) => email.trim().toLowerCase()

/**
 * The headers that name the caller's network address. `cf-connecting-ip` is trusted only
 * when TRUST_PROXY_HEADERS is `true`, which the web entrypoint allows only together with
 * CLOUDFLARE_ONLY=true, so a client cannot set it. Otherwise the only address used is
 * the one the reverse proxy writes itself.
 */
export function clientAddressHeaders(
  trustProxy: boolean = process.env.TRUST_PROXY_HEADERS === 'true',
): string[] {
  return trustProxy ? ['cf-connecting-ip'] : ['x-forwarded-for']
}

/** An email address of a sensible size and shape; anything else never reaches a limit. */
export function looksLikeAddress(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= LONGEST_ADDRESS &&
    ADDRESS_SHAPE.test(value)
  )
}

export type CodeVerdict = 'ok' | 'address' | 'busy'

/**
 * Count a request for a code. `address` when this email address has had its share for
 * the hour, `busy` when addresses without an account have used the hour's overall
 * share (or the table is full). An address that already has an account is held to its
 * own share only.
 */
export function allowCode(
  email: string,
  known: boolean,
  now: number = Date.now(),
): CodeVerdict {
  for (const [address, times] of asked) {
    if (times.every((at) => now - at >= HOUR_MS)) asked.delete(address)
  }
  sentAt = sentAt.filter((at) => now - at < HOUR_MS)
  const recent = (asked.get(key(email)) ?? []).filter(
    (at) => now - at < HOUR_MS,
  )
  if (recent.length >= CODES_PER_HOUR) return 'address'
  if (!known && sentAt.length >= CODES_PER_HOUR_ALL) return 'busy'
  if (!asked.has(key(email)) && asked.size >= MOST_ADDRESSES) return 'busy'
  recent.push(now)
  if (!known) sentAt.push(now)
  asked.set(key(email), recent)
  return 'ok'
}

/** Whether an account already exists for this address (Better Auth keeps it lowercase). */
export async function hasAccount(email: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: authUser.id })
    .from(authUser)
    .where(eq(authUser.email, key(email)))
    .limit(1)
  return Boolean(row)
}

/**
 * Better Auth swallows an error thrown while sending, so a failure is noted here and
 * read back by the route's after hook, which tells the person.
 */
export async function sendCode(email: string, code: string): Promise<void> {
  failed.delete(key(email))
  try {
    const sent = await sendQuietly(
      signInCodeEmail({
        to: email,
        code,
        appUrl: process.env.BETTER_AUTH_URL,
      }),
    )
    if (!sent) failed.add(key(email))
  } catch {
    // The mail setup itself is broken (for example no sender address): still a failure.
    failed.add(key(email))
  }
}

export const takeSendFailure = (email: string): boolean =>
  failed.delete(key(email))

/** For tests. */
export function forgetCodes(): void {
  asked.clear()
  sentAt = []
  failed.clear()
}
