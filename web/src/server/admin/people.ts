import { and, desc, eq, ilike, inArray, isNull, or } from 'drizzle-orm'
import { recordAudit } from '../audit'
import { fulfil } from '../billing/orders'
import { getDb } from '../db/client'
import { authUser, paymentOrder, user } from '../db/schema'
import { NotFoundError, ValidationFailedError, toResult } from '../errors'
import { assertPermission } from '../permissions'
import type { Permission } from '../permissions'

const MAX_RESULTS = 20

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

async function staffWith(
  headers: Headers,
  permission: Permission,
): Promise<{ id: string }> {
  const { auth } = await import('#/lib/auth')
  const session = await auth.api.getSession({ headers })
  const staff = await assertPermission(session, permission)
  return { id: staff.userId }
}

export type PeopleDeps = {
  requireStaff?: (headers: Headers) => Promise<{ id: string }>
  fulfilFn?: (reference: string) => Promise<string>
}

const escapeLike = (raw: string) => raw.replace(/[\\%_]/g, (c) => `\\${c}`)

/** Find people by part of an email or name, with their payments. Staff with `users.read`. */
export async function handlePeopleSearch(
  request: Request,
  deps: PeopleDeps = {},
): Promise<Response> {
  try {
    await (deps.requireStaff ?? ((h) => staffWith(h, 'users.read')))(
      request.headers,
    )
    const q = (new URL(request.url).searchParams.get('q') ?? '').trim()
    if (q.length < 2 || q.length > 100) throw new ValidationFailedError()
    const like = `%${escapeLike(q)}%`
    const db = getDb()
    const people = await db
      .select({
        id: user.id,
        email: authUser.email,
        name: authUser.name,
        verified: authUser.emailVerified,
        guest: authUser.isAnonymous,
        joined: authUser.createdAt,
      })
      .from(authUser)
      .innerJoin(user, eq(user.email, authUser.email))
      .where(or(ilike(authUser.email, like), ilike(authUser.name, like)))
      .orderBy(desc(authUser.createdAt))
      .limit(MAX_RESULTS)
    const orders = people.length
      ? await db
          .select({
            userId: paymentOrder.userId,
            reference: paymentOrder.reference,
            product: paymentOrder.product,
            amountMinor: paymentOrder.amountMinor,
            currency: paymentOrder.currency,
            status: paymentOrder.status,
            createdAt: paymentOrder.createdAt,
          })
          .from(paymentOrder)
          .where(
            inArray(
              paymentOrder.userId,
              people.map((p) => p.id),
            ),
          )
          .orderBy(desc(paymentOrder.createdAt))
      : []
    return json({
      people: people.map((p) => ({
        ...p,
        orders: orders.filter((o) => o.userId === p.id).slice(0, 5),
      })),
    })
  } catch (error) {
    return failure(error)
  }
}

/** Payments taken but no pass given yet, oldest first. Staff with `users.read`. */
export async function handleStuckOrders(
  request: Request,
  deps: PeopleDeps = {},
): Promise<Response> {
  try {
    await (deps.requireStaff ?? ((h) => staffWith(h, 'users.read')))(
      request.headers,
    )
    const rows = await getDb()
      .select({
        reference: paymentOrder.reference,
        email: paymentOrder.email,
        product: paymentOrder.product,
        amountMinor: paymentOrder.amountMinor,
        currency: paymentOrder.currency,
        paidAt: paymentOrder.paidAt,
      })
      .from(paymentOrder)
      .where(
        and(eq(paymentOrder.status, 'paid'), isNull(paymentOrder.grantedAt)),
      )
      .orderBy(paymentOrder.paidAt)
      .limit(50)
    return json({ orders: rows })
  } catch (error) {
    return failure(error)
  }
}

/** Try again to give the pass for a paid order. Logged. Staff with `users.write`. */
export async function handleRetryOrder(
  request: Request,
  deps: PeopleDeps = {},
): Promise<Response> {
  try {
    const staff = await (
      deps.requireStaff ?? ((h) => staffWith(h, 'users.write'))
    )(request.headers)
    let reference: unknown
    try {
      reference = (JSON.parse(await request.text()) as { reference?: unknown })
        .reference
    } catch {
      throw new ValidationFailedError()
    }
    if (typeof reference !== 'string' || !/^jm_[0-9a-f]{24}$/.test(reference)) {
      throw new ValidationFailedError()
    }
    const db = getDb()
    const order = (
      await db
        .select()
        .from(paymentOrder)
        .where(eq(paymentOrder.reference, reference))
    ).at(0)
    if (!order) throw new NotFoundError()
    const outcome = await (deps.fulfilFn ?? ((r) => fulfil(r)))(reference)
    await recordAudit(
      db,
      { userId: staff.id },
      {
        action: 'order.retry',
        targetType: 'order',
        targetId: order.id,
        reason: 'Retried giving the pass for a paid order',
        before: { status: order.status },
        after: { outcome },
      },
    )
    return json({ outcome })
  } catch (error) {
    return failure(error)
  }
}
