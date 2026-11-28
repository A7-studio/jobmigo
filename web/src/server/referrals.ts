import { randomInt } from 'node:crypto'
import { and, count, eq, isNotNull, isNull } from 'drizzle-orm'
import { getDb } from './db/client'
import type { Db } from './db/client'
import { paymentOrder, referral, user } from './db/schema'
import { callEngine } from './engine/client'
import type { EngineCall } from './engine/client'
import { sendQuietly } from './emails'
import { referralRewardEmail } from './lifecycle-emails'
import { logger } from './logger'
import type { EmailProvider } from './mail'

/** Days each side gets when an invited friend buys their first pass. */
export const REFERRAL_DAYS = 7
/** Rewards one person can earn, so a link posted everywhere cannot run forever. */
export const MAX_REWARDS = 10
/** An invite counts only for an account made this recently. */
const CLAIM_WINDOW_MS = 7 * 86_400_000

// No 0/O or 1/I, so a code read aloud or copied by hand is still right.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const REF = /^[A-HJ-NP-Z2-9]{8}$/

export function cleanRef(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const code = raw.trim().toUpperCase()
  return REF.test(code) ? code : null
}

const newCode = () =>
  Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')

/** The person's own invite code, made the first time it is asked for. */
export async function referralCodeFor(
  userId: string,
  db: Db = getDb(),
): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const rows = await db
      .select({ code: user.referralCode })
      .from(user)
      .where(eq(user.id, userId))
    const existing = rows.at(0)?.code
    if (existing) return existing
    try {
      await db
        .update(user)
        .set({ referralCode: newCode() })
        .where(and(eq(user.id, userId), isNull(user.referralCode)))
    } catch {
      // Another account already has this code: try a new one.
    }
  }
  throw new Error('could not make an invite code')
}

export type InviteStats = { joined: number; rewarded: number }

export async function inviteStats(
  userId: string,
  db: Db = getDb(),
): Promise<InviteStats> {
  const [joined] = await db
    .select({ n: count() })
    .from(referral)
    .where(eq(referral.referrerId, userId))
  const [rewarded] = await db
    .select({ n: count() })
    .from(referral)
    .where(and(eq(referral.referrerId, userId), isNotNull(referral.rewardedAt)))
  return { joined: joined.n, rewarded: rewarded.n }
}

export type ClaimOutcome = 'claimed' | 'ignored'

/**
 * Note that a new account came from someone's invite link. Quietly ignored for an unknown
 * code, your own code, an account older than a week, or one already claimed.
 */
export async function claimReferral(
  person: { id: string; createdAt: Date },
  raw: unknown,
  db: Db = getDb(),
  now: Date = new Date(),
): Promise<ClaimOutcome> {
  const code = cleanRef(raw)
  if (!code) return 'ignored'
  if (now.getTime() - person.createdAt.getTime() > CLAIM_WINDOW_MS) {
    return 'ignored'
  }
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.referralCode, code), eq(user.status, 'active')))
  const referrer = rows.at(0)
  if (!referrer || referrer.id === person.id) return 'ignored'
  const added = await db
    .insert(referral)
    .values({ referrerId: referrer.id, referredId: person.id })
    .onConflictDoNothing()
    .returning({ id: referral.id })
  return added.length > 0 ? 'claimed' : 'ignored'
}

export type RewardDeps = {
  db?: Db
  fetchFn?: EngineCall['fetchFn']
  env?: EngineCall['env']
  mail?: EmailProvider
}

type Pass = { plan: string; until: string | null }

/**
 * After a granted payment: if it is the buyer's first and they came from an invite, add
 * days to both passes, once. The friend's own pass grows; the inviter's running pass grows,
 * or they get 7 days of the smallest pass sold in the friend's currency. Never throws:
 * the payment is already done.
 */
export async function rewardReferral(
  buyer: { userId: string; plan: string },
  deps: RewardDeps = {},
): Promise<boolean> {
  const db = deps.db ?? getDb()
  try {
    const [granted] = await db
      .select({ n: count() })
      .from(paymentOrder)
      .where(
        and(
          eq(paymentOrder.userId, buyer.userId),
          eq(paymentOrder.status, 'granted'),
        ),
      )
    if (granted.n !== 1) return false
    const claimed = await db
      .update(referral)
      .set({ rewardedAt: new Date() })
      .where(
        and(eq(referral.referredId, buyer.userId), isNull(referral.rewardedAt)),
      )
      .returning()
    const row = claimed.at(0)
    if (!row) return false

    const engine = (path: string, init: object) =>
      callEngine<Pass>(path, {
        userId: buyer.userId,
        fetchFn: deps.fetchFn,
        env: deps.env,
        ...init,
      })
    await engine(`/internal/admin/pass/${buyer.userId}`, {
      method: 'PUT',
      body: { plan: buyer.plan, days: REFERRAL_DAYS },
    })

    const stats = await inviteStats(row.referrerId, db)
    if (stats.rewarded > MAX_REWARDS) return true
    const path = `/internal/admin/pass/${row.referrerId}`
    const current = await engine(path, { method: 'GET' })
    await engine(path, {
      method: 'PUT',
      body: {
        plan:
          current.plan !== 'free'
            ? current.plan
            : ['starter', 'plus', 'ke_pro'].includes(buyer.plan)
              ? 'starter'
              : 'week',
        days: REFERRAL_DAYS,
      },
    })
    const inviters = await db
      .select({ email: user.email, name: user.displayName })
      .from(user)
      .where(eq(user.id, row.referrerId))
    const inviter = inviters.at(0)
    if (inviter) {
      await sendQuietly(
        referralRewardEmail({
          to: inviter.email,
          name: inviter.name,
          days: REFERRAL_DAYS,
          appUrl: process.env.BETTER_AUTH_URL ?? '',
        }),
        deps.mail,
      )
    }
    return true
  } catch (error) {
    // Staff can see the referral row and add the days by hand.
    logger.warn('referral reward failed', {
      error: error instanceof Error ? error.name : 'unknown',
    })
    return false
  }
}

// HTTP -----------------------------------------------------------------------

export type ReferralHttpDeps = {
  db?: Db
  requireUser?: (
    headers: Headers,
  ) => Promise<{ id: string; createdAt: Date; guest?: boolean }>
  baseUrl?: string
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    },
  })
}

async function signedIn(request: Request, deps: ReferralHttpDeps) {
  const { requireUser } = await import('./identity')
  const person = await (deps.requireUser ?? requireUser)(request.headers)
  return person.guest === true ? null : person
}

/** The caller's invite link and how many people it has brought. */
export async function handleInvite(
  request: Request,
  deps: ReferralHttpDeps = {},
): Promise<Response> {
  const { toResult } = await import('./errors')
  try {
    const person = await signedIn(request, deps)
    if (!person) {
      return json(
        { code: 'account_required', message: 'Create a free account first.' },
        403,
      )
    }
    const code = await referralCodeFor(person.id, deps.db)
    const base = (
      deps.baseUrl ??
      process.env.PUBLIC_URL ??
      process.env.BETTER_AUTH_URL ??
      ''
    ).replace(/\/$/, '')
    return json({
      code,
      link: `${base}/?ref=${code}`,
      days: REFERRAL_DAYS,
      ...(await inviteStats(person.id, deps.db)),
    })
  } catch (error) {
    const { status, code, message } = toResult(error)
    return json({ code, message }, status)
  }
}

/** A new account says which invite link it came from. */
export async function handleClaim(
  request: Request,
  deps: ReferralHttpDeps = {},
): Promise<Response> {
  const { toResult } = await import('./errors')
  try {
    const person = await signedIn(request, deps)
    // A guest keeps the code in their browser until they make an account.
    if (!person) {
      return json(
        { code: 'account_required', message: 'Create a free account first.' },
        403,
      )
    }
    const text = await request.text()
    let code: unknown = null
    if (text.length <= 1024) {
      try {
        code = (JSON.parse(text) as { code?: unknown } | null)?.code
      } catch {
        // ignored below
      }
    }
    return json({ status: await claimReferral(person, code, deps.db) })
  } catch (error) {
    const { status, code, message } = toResult(error)
    return json({ code, message }, status)
  }
}
