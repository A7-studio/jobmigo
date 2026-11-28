import { eq } from 'drizzle-orm'
import { recordAudit } from '../audit'
import { getDb } from '../db/client'
import { user } from '../db/schema'
import { callEngine } from '../engine/client'
import type { EngineCall } from '../engine/client'
import { NotFoundError, ValidationFailedError, toResult } from '../errors'
import { assertPermission } from '../permissions'

const PLANS = ['free', 'starter', 'plus', 'week', 'ke_pro', 'pro'] as const
const MAX_BODY_BYTES = 2 * 1024

type Pass = { plan: string; until: string | null }
type Found = { id: string; email: string; displayName: string | null }

export type PassDeps = {
  fetchFn?: EngineCall['fetchFn']
  env?: EngineCall['env']
  requireStaff?: (headers: Headers) => Promise<{ id: string }>
  findUser?: (email: string) => Promise<Found | null>
  record?: (
    staff: { id: string },
    input: Parameters<typeof recordAudit>[2],
  ) => Promise<unknown>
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

function failure(error: unknown): Response {
  const { status, code, message } = toResult(error)
  return json({ code, message }, status)
}

/** The caller, only if their session is active staff who may manage people. */
async function usersWriter(headers: Headers): Promise<{ id: string }> {
  const { auth } = await import('#/lib/auth')
  const session = await auth.api.getSession({ headers })
  const staff = await assertPermission(session, 'users.write')
  return { id: staff.userId }
}

async function findByEmail(email: string): Promise<Found | null> {
  const rows = await getDb()
    .select({
      id: user.id,
      email: user.email,
      displayName: user.displayName,
    })
    .from(user)
    .where(eq(user.email, email))
  return rows.at(0) ?? null
}

const cleanEmail = (raw: unknown): string => {
  if (typeof raw !== 'string') throw new ValidationFailedError()
  const email = raw.trim().toLowerCase()
  if (!email || email.length > 254 || !email.includes('@')) {
    throw new ValidationFailedError()
  }
  return email
}

async function person(deps: PassDeps, email: string): Promise<Found> {
  const found = await (deps.findUser ?? findByEmail)(email)
  if (!found) throw new NotFoundError()
  return found
}

function engine(deps: PassDeps, staffId: string, path: string, init: object) {
  return callEngine<Pass>(path, {
    userId: staffId,
    fetchFn: deps.fetchFn,
    env: deps.env,
    ...init,
  })
}

/** Who this email is, and what pass they are on. Staff with `users.write` only. */
export async function handlePassLookup(
  request: Request,
  deps: PassDeps = {},
): Promise<Response> {
  try {
    const staff = await (deps.requireStaff ?? usersWriter)(request.headers)
    const email = cleanEmail(new URL(request.url).searchParams.get('email'))
    const found = await person(deps, email)
    const current = await engine(
      deps,
      staff.id,
      `/internal/admin/pass/${found.id}`,
      { method: 'GET' },
    )
    return json({ email: found.email, name: found.displayName, ...current })
  } catch (error) {
    return failure(error)
  }
}

/** Give someone a pass, or end theirs. A reason is required and every grant is logged. */
export async function handlePassGrant(
  request: Request,
  deps: PassDeps = {},
): Promise<Response> {
  try {
    const staff = await (deps.requireStaff ?? usersWriter)(request.headers)
    const declared = Number(request.headers.get('content-length'))
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      throw new ValidationFailedError()
    }
    let body: Record<string, unknown>
    try {
      const text = await request.text()
      if (text.length > MAX_BODY_BYTES) throw new ValidationFailedError()
      body = JSON.parse(text) as Record<string, unknown>
    } catch {
      throw new ValidationFailedError()
    }
    const email = cleanEmail(body.email)
    const plan = body.plan
    const days = body.days
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    if (
      typeof plan !== 'string' ||
      !(PLANS as readonly string[]).includes(plan) ||
      !reason ||
      reason.length > 200 ||
      (plan !== 'free' &&
        (typeof days !== 'number' ||
          !Number.isInteger(days) ||
          days < 1 ||
          days > 400))
    ) {
      throw new ValidationFailedError()
    }
    const found = await person(deps, email)
    const path = `/internal/admin/pass/${found.id}`
    const before = await engine(deps, staff.id, path, { method: 'GET' })
    const after = await engine(deps, staff.id, path, {
      method: 'PUT',
      body: plan === 'free' ? { plan } : { plan, days },
    })
    await (
      deps.record ?? ((s, i) => recordAudit(getDb(), { userId: s.id }, i))
    )(staff, {
      action: 'pass.grant',
      targetType: 'user',
      targetId: found.id,
      reason,
      before,
      after,
    })
    return json({ email: found.email, name: found.displayName, ...after })
  } catch (error) {
    return failure(error)
  }
}
