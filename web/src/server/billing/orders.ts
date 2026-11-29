import { track } from '../analytics'
import { randomBytes } from 'node:crypto'
import { and, desc, eq, gt, inArray, isNull, lt, or } from 'drizzle-orm'
import { getDb } from '../db/client'
import type { Db } from '../db/client'
import { paymentOrder, user } from '../db/schema'
import { callEngine } from '../engine/client'
import type { EngineCall } from '../engine/client'
import { logger } from '../logger'
import { amountMinor, money, productById } from '#/lib/pricing'
import { planName } from '#/lib/usage-api'
import type { Product } from '#/lib/pricing'
import { receiptEmail, sendQuietly } from '../emails'
import type { EmailProvider } from '../mail'
import { rewardReferral } from '../referrals'
import { verifyPayment } from './paystack'
import { countUse, discounted } from './promos'
import type { Promo } from './promos'

export type Order = typeof paymentOrder.$inferSelect
export type Deps = {
  db?: Db
  fetchFn?: EngineCall['fetchFn']
  env?: EngineCall['env']
  /** Paystack's fetch, separate from the engine's so each can be faked. */
  payFetch?: (input: string, init: RequestInit) => Promise<Response>
  mail?: EmailProvider
}

export type Outcome = 'granted' | 'paid' | 'pending' | 'failed' | 'unknown'

// A claimed payment whose grant did not finish is tried again after this long.
const RETRY_AFTER_MS = 2 * 60 * 1000

export async function createOrder(
  person: { id: string; email: string },
  product: Product,
  db: Db = getDb(),
  promo: Pick<Promo, 'code' | 'percentOff'> | null = null,
): Promise<Order> {
  const reference = `jm_${randomBytes(12).toString('hex')}`
  const { currency } = product
  const full = amountMinor(product)
  const charged = promo ? discounted(full, promo.percentOff, currency) : full
  const [row] = await db
    .insert(paymentOrder)
    .values({
      userId: person.id,
      email: person.email,
      product: product.id,
      plan: product.plan,
      days: product.days,
      amountMinor: charged,
      currency,
      reference,
      promoCode: promo?.code ?? null,
      discountMinor: full - charged,
    })
    .returning()
  return row
}

export async function orderFor(
  reference: string,
  db: Db = getDb(),
): Promise<Order | undefined> {
  const rows = await db
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.reference, reference))
  return rows.at(0)
}

/** The pass the person holds after a payment, as the engine answers it. */
type Held = { plan: string; until: string | null }

async function grant(order: Order, deps: Deps): Promise<Held | null> {
  try {
    return await callEngine<Held>(`/internal/admin/pass/${order.userId}`, {
      userId: order.userId,
      method: 'PUT',
      // Bought: the engine adds the days and never refuses them.
      body: { plan: order.plan, days: order.days, paid: true },
      fetchFn: deps.fetchFn,
      env: deps.env,
    })
  } catch (error) {
    // The money is taken and recorded as paid; staff can see it and fix it by hand.
    logger.warn('pass grant failed after payment', {
      orderId: order.id,
      error: error instanceof Error ? error.name : 'unknown',
    })
    return null
  }
}

/**
 * Turn a payment into a pass, once. Asks Paystack what really happened, checks the amount
 * and currency against our own order, claims the order so two calls (the webhook and the
 * person coming back) cannot both grant, then gives the pass.
 */
export async function fulfil(
  reference: string,
  deps: Deps = {},
): Promise<Outcome> {
  const db = deps.db ?? getDb()
  const order = await orderFor(reference, db)
  if (!order) return 'unknown'
  if (order.status === 'granted') return 'granted'
  if (order.status === 'failed') return 'failed'

  const seen = await verifyPayment(reference, {
    fetchFn: deps.payFetch,
    env: deps.env,
  })
  if (seen.status !== 'success') return 'pending'
  if (
    seen.reference !== order.reference ||
    seen.amountMinor !== order.amountMinor ||
    seen.currency !== order.currency
  ) {
    await db
      .update(paymentOrder)
      .set({ status: 'failed' })
      .where(eq(paymentOrder.id, order.id))
    logger.warn('payment did not match its order', { orderId: order.id })
    return 'failed'
  }

  const stale = new Date(Date.now() - RETRY_AFTER_MS)
  const claimed = await db
    .update(paymentOrder)
    .set({ status: 'paid', paidAt: new Date(), providerId: seen.providerId })
    .where(
      and(
        eq(paymentOrder.id, order.id),
        or(
          eq(paymentOrder.status, 'pending'),
          and(
            eq(paymentOrder.status, 'paid'),
            isNull(paymentOrder.grantedAt),
            lt(paymentOrder.paidAt, stale),
          ),
        ),
      ),
    )
    .returning()
  const mine = claimed.at(0)
  if (!mine) return 'paid' // someone else is giving the pass right now
  const held = await grant(mine, deps)
  if (!held) return 'paid'
  await db
    .update(paymentOrder)
    .set({ status: 'granted', grantedAt: new Date() })
    .where(eq(paymentOrder.id, mine.id))
  // Only the call that claimed the order gets here, so the receipt and event go out once.
  if (mine.promoCode) await countUse(mine.promoCode, db)
  track(mine.userId, 'pass_bought', {
    plan: mine.plan,
    days: mine.days,
    currency: mine.currency,
    amount: mine.amountMinor / 100,
    promo: mine.promoCode !== null,
  })
  const product = productById(mine.product)
  await sendQuietly(
    receiptEmail({
      to: mine.email,
      label: product?.label ?? `${mine.days}-day`,
      endsOn: held.until ? await endDate(held.until, mine.userId, db) : null,
      // A smaller pass paid over a bigger one becomes days of the bigger one.
      addedTo: held.plan === mine.plan ? null : planName(held.plan),
      price: money(mine.amountMinor / 100, mine.currency),
      reference: mine.reference,
      appUrl: process.env.BETTER_AUTH_URL ?? '',
    }),
    deps.mail,
  )
  // A first pass bought from an invite link adds days for both people.
  await rewardReferral(
    { userId: mine.userId, plan: mine.plan },
    { db, fetchFn: deps.fetchFn, env: deps.env, mail: deps.mail },
  )
  return 'granted'
}

/** The day a pass ends, written for the person's own time zone. */
async function endDate(until: string, userId: string, db: Db): Promise<string> {
  const write = (timeZone: string) =>
    new Date(until).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone,
    })
  try {
    const rows = await db
      .select({ timezone: user.timezone })
      .from(user)
      .where(eq(user.id, userId))
    return write(rows.at(0)?.timezone ?? 'Africa/Nairobi')
  } catch {
    // The pass is already given and nothing runs this again, so neither a failed read
    // nor a zone this machine does not know may stop the receipt and what follows it.
    return write('Africa/Nairobi')
  }
}

/** Remove an order that never reached Paystack. Only one still pending is removed. */
export async function dropOrder(id: string, db: Db = getDb()): Promise<void> {
  await db
    .delete(paymentOrder)
    .where(and(eq(paymentOrder.id, id), eq(paymentOrder.status, 'pending')))
}

/** A payment as the person sees it in their history. */
export type PaymentRow = {
  reference: string
  product: string
  days: number
  amountMinor: number
  discountMinor: number
  currency: string
  promoCode: string | null
  status: 'granted' | 'paid' | 'pending' | 'failed'
  createdAt: string
  paidAt: string | null
}

// A started payment that never finished is noise after an hour.
const PENDING_SHOWN_MS = 60 * 60 * 1000

/** The person's own payments, newest first: finished ones, and any started in the last hour. */
export async function ordersOf(
  userId: string,
  db: Db = getDb(),
  now: Date = new Date(),
): Promise<PaymentRow[]> {
  const rows = await db
    .select()
    .from(paymentOrder)
    .where(
      and(
        eq(paymentOrder.userId, userId),
        or(
          inArray(paymentOrder.status, ['granted', 'paid', 'failed']),
          and(
            eq(paymentOrder.status, 'pending'),
            gt(
              paymentOrder.createdAt,
              new Date(now.getTime() - PENDING_SHOWN_MS),
            ),
          ),
        ),
      ),
    )
    .orderBy(desc(paymentOrder.createdAt))
    .limit(24)
  return rows.map((o) => ({
    reference: o.reference,
    product: o.product,
    days: o.days,
    amountMinor: o.amountMinor,
    discountMinor: o.discountMinor,
    currency: o.currency,
    promoCode: o.promoCode,
    status: o.status as PaymentRow['status'],
    createdAt: o.createdAt.toISOString(),
    paidAt: o.paidAt ? o.paidAt.toISOString() : null,
  }))
}
