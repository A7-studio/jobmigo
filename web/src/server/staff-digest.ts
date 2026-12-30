import { and, eq } from 'drizzle-orm'
import { todayView } from '#/lib/admin-today'
import { dueFollowUps } from '#/lib/analytics-view'
import type { Job } from '#/lib/jobs-api'
import { listOpportunities } from './admin/ai-training'
import { getDb } from './db/client'
import type { Db } from './db/client'
import {
  authUser,
  emailLog,
  rolePermission,
  staffMember,
  user,
} from './db/schema'
import { sendQuietly } from './emails'
import { callEngine } from './engine/client'
import { logger } from './logger'
import type { EmailMessage } from './mail'
import { staffDigestEmail } from './staff-digest-email'

/** Sent from this hour, Nairobi time... */
export const FROM_HOUR = 7
/** ...and not after this one, so a quiet morning never turns into an afternoon email. */
export const UNTIL_HOUR = 12

const ZONE = 'Africa/Nairobi'

export function nairobi(now: Date): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONE,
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

type Deps = {
  db?: Db
  now?: Date
  /** The person's saved jobs; empty if the engine cannot be reached. */
  jobs?: (userId: string) => Promise<Job[]>
  send?: (m: EmailMessage) => Promise<boolean>
}

const savedJobs = async (userId: string): Promise<Job[]> => {
  try {
    return await callEngine<Job[]>('/internal/jobs?status=saved', { userId })
  } catch {
    return []
  }
}

function appUrl(): string {
  return (process.env.PUBLIC_URL ?? process.env.BETTER_AUTH_URL ?? '').replace(
    /\/$/,
    '',
  )
}

/**
 * One morning email to each staff member who runs the tracker. Returns how many went out.
 * The email log row is claimed first, so there is one per person per day.
 */
export async function runStaffDigest(deps: Deps = {}): Promise<number> {
  const now = deps.now ?? new Date()
  const { date, hour } = nairobi(now)
  if (hour < FROM_HOUR || hour >= UNTIL_HOUR) return 0
  const db = deps.db ?? getDb()
  const send = deps.send ?? sendQuietly
  const jobs = deps.jobs ?? savedJobs
  const base = appUrl()

  const staff = await db
    .select({ id: user.id, email: user.email })
    .from(staffMember)
    .innerJoin(
      rolePermission,
      and(
        eq(rolePermission.roleId, staffMember.roleId),
        eq(rolePermission.permission, 'jobs.write'),
      ),
    )
    .innerJoin(user, eq(user.id, staffMember.userId))
    .innerJoin(authUser, eq(authUser.id, user.authSubject))
    .where(and(eq(user.status, 'active'), eq(authUser.emailVerified, true)))

  let sent = 0
  for (const person of staff) {
    const once = and(
      eq(emailLog.userId, person.id),
      eq(emailLog.kind, 'staff_digest'),
      eq(emailLog.key, date),
    )
    // Checked first so the engine is not asked again after today's email went.
    const done = await db.select({ id: emailLog.id }).from(emailLog).where(once)
    if (done.length > 0) continue
    const message = staffDigestEmail({
      to: person.email,
      view: todayView(await listOpportunities(person.id, db), date),
      followUps: dueFollowUps(await jobs(person.id), now),
      appUrl: base,
    })
    if (!message) continue
    const claimed = await db
      .insert(emailLog)
      .values({ userId: person.id, kind: 'staff_digest', key: date })
      .onConflictDoNothing()
      .returning({ id: emailLog.id })
    if (claimed.length === 0) continue
    if (await send(message)) sent += 1
    else await db.delete(emailLog).where(once)
  }
  return sent
}

const EVERY_MS = 10 * 60_000

/** Started once per server process; never in tests. */
export function startStaffDigest(): void {
  const flag = globalThis as { __staffDigest?: boolean }
  if (
    flag.__staffDigest ||
    process.env.VITEST ||
    process.env.NODE_ENV === 'test' ||
    process.env.LIFECYCLE_EMAILS === 'off'
  ) {
    return
  }
  flag.__staffDigest = true
  const pass = async () => {
    try {
      const sent = await runStaffDigest()
      if (sent > 0) logger.info('staff digest sent', { sent })
    } catch (error) {
      logger.warn('staff digest failed', {
        error: error instanceof Error ? error.message : 'unknown',
      })
    }
  }
  setTimeout(() => void pass(), 90_000).unref()
  setInterval(() => void pass(), EVERY_MS).unref()
}
