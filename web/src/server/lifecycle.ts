import { createHmac, timingSafeEqual } from 'node:crypto'
import { and, eq, isNull, or } from 'drizzle-orm'
import { getDb } from './db/client'
import type { Db } from './db/client'
import { authUser, emailLog, user } from './db/schema'
import { callEngine } from './engine/client'
import { sendQuietly } from './emails'
import type { EmailMessage } from './mail'
import {
  digestEmail,
  passEndingEmail,
  welcomeEmail,
  winBackEmail,
} from './lifecycle-emails'
import { logger } from './logger'

export type Kind = 'welcome' | 'digest' | 'pass_ending' | 'win_back'
/** The two kinds a person can switch off, and what each unsubscribe link stops. */
export type OptOut = 'digest' | 'news'

export type Person = {
  id: string
  email: string
  name: string | null
  timezone: string
  createdAt: Date
  verified: boolean
  emailDigest: boolean
  emailNews: boolean
}

export type Summary = {
  plan: string | null
  until: string | null
  newMatches: number
  top: {
    title: string
    company: string
    score: number
    location?: string | null
    salary?: string | null
    postedAt?: string | null
    reason?: string | null
  }[]
}

export type Planned = { kind: Kind; key: string }

const HOUR = 3_600_000
const DAY = 24 * HOUR
/** A welcome is only sent to an account this new, so a deploy never welcomes old users. */
export const WELCOME_WITHIN = 2 * DAY
/** The digest goes at or after this hour of the person's own morning. */
export const DIGEST_HOUR = 8
export const PASS_ENDING_WITHIN = 2 * DAY
/** Win-back goes between one and two weeks after a pass ended. */
export const WIN_BACK_FROM = 7 * DAY
export const WIN_BACK_UNTIL = 14 * DAY

function localParts(now: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const get = (type: string) => parts.find((x) => x.type === type)?.value ?? ''
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hour: Number(get('hour')),
  }
}

/**
 * Which emails are due for one person now. Pure: the email log decides afterwards whether
 * each was already sent, by its kind and key.
 */
export function plan(
  person: Person,
  summary: Summary | null,
  now: Date,
): Planned[] {
  const due: Planned[] = []
  if (now.getTime() - person.createdAt.getTime() <= WELCOME_WITHIN) {
    due.push({ kind: 'welcome', key: 'once' })
  }
  if (!summary) return due
  const until = summary.until ? new Date(summary.until) : null
  const paid = summary.plan !== null && summary.plan !== 'free'
  if (paid && until) {
    const left = until.getTime() - now.getTime()
    if (left > 0 && left <= PASS_ENDING_WITHIN) {
      due.push({ kind: 'pass_ending', key: until.toISOString() })
    }
    const since = -left
    if (
      person.verified &&
      person.emailNews &&
      since >= WIN_BACK_FROM &&
      since <= WIN_BACK_UNTIL
    ) {
      due.push({ kind: 'win_back', key: until.toISOString() })
    }
  }
  const local = localParts(now, person.timezone)
  if (
    person.verified &&
    person.emailDigest &&
    summary.newMatches > 0 &&
    local.hour >= DIGEST_HOUR
  ) {
    due.push({ kind: 'digest', key: local.date })
  }
  return due
}

// Unsubscribe links -------------------------------------------------------

function secret(): string {
  const value = process.env.BETTER_AUTH_SECRET
  if (!value) throw new Error('Missing environment variable BETTER_AUTH_SECRET')
  return value
}

const sign = (userId: string, what: OptOut) =>
  createHmac('sha256', secret())
    .update(`unsubscribe:${userId}:${what}`)
    .digest('base64url')

export function unsubscribeToken(userId: string, what: OptOut): string {
  return `${userId}.${what}.${sign(userId, what)}`
}

export function readUnsubscribeToken(
  token: string,
): { userId: string; what: OptOut } | null {
  const [userId, what, mac] = token.split('.')
  if (!userId || !mac || (what !== 'digest' && what !== 'news')) return null
  const want = Buffer.from(sign(userId, what))
  const got = Buffer.from(mac)
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null
  return { userId, what }
}

/** Switch one kind of email off for the person the token names. */
export async function unsubscribe(
  token: string,
  db: Db = getDb(),
): Promise<'done' | 'invalid'> {
  const read = readUnsubscribeToken(token)
  if (!read) return 'invalid'
  await db
    .update(user)
    .set(read.what === 'digest' ? { emailDigest: false } : { emailNews: false })
    .where(eq(user.id, read.userId))
  return 'done'
}

// Sending -----------------------------------------------------------------

function appUrl(): string {
  return (process.env.PUBLIC_URL ?? process.env.BETTER_AUTH_URL ?? '').replace(
    /\/$/,
    '',
  )
}

export function compose(
  item: Planned,
  person: Person,
  summary: Summary | null,
  base: string,
): EmailMessage | null {
  const off = (what: OptOut) =>
    `${base}/email/unsubscribe?token=${encodeURIComponent(unsubscribeToken(person.id, what))}`
  const common = { to: person.email, name: person.name, appUrl: base }
  switch (item.kind) {
    case 'welcome':
      return welcomeEmail(common)
    case 'digest':
      return summary
        ? digestEmail({
            ...common,
            count: summary.newMatches,
            top: summary.top,
            unsubscribeUrl: off('digest'),
          })
        : null
    case 'pass_ending':
      return passEndingEmail({
        ...common,
        until: new Date(item.key),
        timezone: person.timezone,
      })
    case 'win_back':
      return winBackEmail({ ...common, unsubscribeUrl: off('news') })
  }
}

/**
 * Claim the (person, kind, key) row first, so two servers or two ticks never send twice.
 * If the send fails the claim is removed and the next tick tries again.
 */
async function sendOnce(
  db: Db,
  person: Person,
  item: Planned,
  message: EmailMessage,
  send: (m: EmailMessage) => Promise<boolean>,
): Promise<boolean> {
  const claimed = await db
    .insert(emailLog)
    .values({ userId: person.id, kind: item.kind, key: item.key })
    .onConflictDoNothing()
    .returning({ id: emailLog.id })
  const row = claimed.at(0)
  if (!row) return false
  if (await send(message)) return true
  await db.delete(emailLog).where(eq(emailLog.id, row.id))
  return false
}

type Deps = {
  db?: Db
  now?: Date
  summarize?: (userId: string) => Promise<Summary | null>
  send?: (m: EmailMessage) => Promise<boolean>
}

const engineSummary = async (userId: string): Promise<Summary | null> => {
  try {
    return await callEngine<Summary>('/internal/lifecycle', { userId })
  } catch {
    return null
  }
}

/** One pass over every real, active account. Returns how many emails went out. */
export async function runLifecycle(deps: Deps = {}): Promise<number> {
  const db = deps.db ?? getDb()
  const now = deps.now ?? new Date()
  const summarize = deps.summarize ?? engineSummary
  const send = deps.send ?? sendQuietly
  const base = appUrl()
  const people: Person[] = await db
    .select({
      id: user.id,
      email: user.email,
      name: user.displayName,
      timezone: user.timezone,
      createdAt: user.createdAt,
      verified: authUser.emailVerified,
      emailDigest: user.emailDigest,
      emailNews: user.emailNews,
    })
    .from(user)
    .innerJoin(authUser, eq(authUser.id, user.authSubject))
    .where(
      and(
        eq(user.status, 'active'),
        or(isNull(authUser.isAnonymous), eq(authUser.isAnonymous, false)),
      ),
    )
  let sent = 0
  for (const person of people) {
    const summary = await summarize(person.id)
    for (const item of plan(person, summary, now)) {
      const message = compose(item, person, summary, base)
      if (message && (await sendOnce(db, person, item, message, send)))
        sent += 1
    }
  }
  return sent
}

const EVERY_MS = 60 * 60_000

/** Started once per server process; never in tests. */
export function startLifecycleMailer(): void {
  const flag = globalThis as { __lifecycleMailer?: boolean }
  if (
    flag.__lifecycleMailer ||
    process.env.VITEST ||
    process.env.NODE_ENV === 'test' ||
    process.env.LIFECYCLE_EMAILS === 'off'
  ) {
    return
  }
  flag.__lifecycleMailer = true
  const pass = async () => {
    try {
      const sent = await runLifecycle()
      if (sent > 0) logger.info('lifecycle emails sent', { sent })
    } catch (error) {
      logger.warn('lifecycle pass failed', {
        error: error instanceof Error ? error.message : 'unknown',
      })
    }
  }
  setTimeout(() => void pass(), 60_000).unref()
  setInterval(() => void pass(), EVERY_MS).unref()
}
