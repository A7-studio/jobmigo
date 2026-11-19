import { recordAudit } from '../audit'
import { getDb } from '../db/client'
import type { Db } from '../db/client'
import {
  ConflictError,
  NotFoundError,
  ValidationFailedError,
  toResult,
} from '../errors'
import { assertPermission } from '../permissions'
import {
  cleanCode,
  createPromo,
  listPromos,
  readPromoInput,
  setPromoActive,
} from '../billing/promos'

const MAX_BODY_BYTES = 2 * 1024

export type PromoAdminDeps = {
  db?: Db
  requireStaff?: (headers: Headers) => Promise<{ id: string }>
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

/** Promo codes change what people pay, so they need the same right as giving passes. */
async function usersWriter(headers: Headers): Promise<{ id: string }> {
  const { auth } = await import('#/lib/auth')
  const session = await auth.api.getSession({ headers })
  const staff = await assertPermission(session, 'users.write')
  return { id: staff.userId }
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) throw new ValidationFailedError()
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>
    }
  } catch {
    // falls through
  }
  throw new ValidationFailedError()
}

const audit = (deps: PromoAdminDeps) =>
  deps.record ??
  ((s: { id: string }, i: Parameters<typeof recordAudit>[2]) =>
    recordAudit(deps.db ?? getDb(), { userId: s.id }, i))

export async function handlePromoList(
  request: Request,
  deps: PromoAdminDeps = {},
): Promise<Response> {
  try {
    await (deps.requireStaff ?? usersWriter)(request.headers)
    return json({ promos: await listPromos(deps.db) })
  } catch (error) {
    return failure(error)
  }
}

export async function handlePromoCreate(
  request: Request,
  deps: PromoAdminDeps = {},
): Promise<Response> {
  try {
    const staff = await (deps.requireStaff ?? usersWriter)(request.headers)
    const body = await readBody(request)
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    if (!reason || reason.length > 200) throw new ValidationFailedError()
    const input = readPromoInput(body)
    const made = await createPromo(input, deps.db)
    if (!made) throw new ConflictError('A code with that name already exists.')
    await audit(deps)(staff, {
      action: 'promo.create',
      targetType: 'promo_code',
      targetId: made.id,
      reason,
      after: made,
    })
    return json(made, 201)
  } catch (error) {
    return failure(error)
  }
}

export async function handlePromoToggle(
  request: Request,
  deps: PromoAdminDeps = {},
): Promise<Response> {
  try {
    const staff = await (deps.requireStaff ?? usersWriter)(request.headers)
    const body = await readBody(request)
    const code = cleanCode(body.code)
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    if (
      !code ||
      typeof body.active !== 'boolean' ||
      !reason ||
      reason.length > 200
    ) {
      throw new ValidationFailedError()
    }
    const changed = await setPromoActive(code, body.active, deps.db)
    if (!changed) throw new NotFoundError()
    await audit(deps)(staff, {
      action: body.active ? 'promo.enable' : 'promo.disable',
      targetType: 'promo_code',
      targetId: changed.id,
      reason,
      after: { active: changed.active },
    })
    return json(changed)
  } catch (error) {
    return failure(error)
  }
}
