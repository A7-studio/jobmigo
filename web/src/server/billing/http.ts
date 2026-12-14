import { z } from 'zod'
import {
  NotFoundError,
  TooManyRequestsError,
  ValidationFailedError,
  toResult,
} from '../errors'
import { readBody } from '../body'
import { createRateLimiter } from '../rate-limit'
import type { RateLimiter } from '../rate-limit'
import { callEngine } from '../engine/client'
import { track } from '../analytics'
import { postHogLog } from '../posthog-logs'
import { requireUser } from '../identity'
import type { AppUser } from '../identity'
import { createOrder, dropOrder, fulfil, orderFor, ordersOf } from './orders'
import type { Deps as OrderDeps } from './orders'
import { initializePayment, secretKey, webhookTrusted } from './paystack'
import { usablePromo } from './promos'
import { channelsFor, currencyOf, isSmaller, productById } from '#/lib/pricing'

const MAX_BODY = 64 * 1024
// Enough to fix a typo or two; too few to guess codes.
const promoTries = createRateLimiter({ max: 10, windowMs: 15 * 60 * 1000 })

export type BillingDeps = OrderDeps & {
  requireUser?: (headers: Headers) => Promise<AppUser & { guest?: boolean }>
  baseUrl?: string
  promoLimiter?: RateLimiter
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

const failure = (error: unknown) => {
  const { status, code, message } = toResult(error)
  return json({ code, message }, status)
}

const checkoutBody = z.object({
  product: z.string().max(60),
  currency: z.string().max(10).optional(),
  promo: z.string().max(60).optional(),
})
const promoBody = z.object({ code: z.string().max(60) })
const confirmBody = z.object({ reference: z.string().max(80) })

function baseUrl(deps: BillingDeps): string {
  const env = deps.env ?? process.env
  return (deps.baseUrl ?? env.PUBLIC_URL ?? env.BETTER_AUTH_URL ?? '').replace(
    /\/$/,
    '',
  )
}

function tryPromo(code: unknown, userId: string, deps: BillingDeps) {
  if (!(deps.promoLimiter ?? promoTries).take(userId)) {
    throw new TooManyRequestsError()
  }
  return usablePromo(code, userId, deps.db)
}

/** Start paying for a pass. Needs an account: a guest has nothing to attach it to. */
export async function handleCheckout(
  request: Request,
  deps: BillingDeps = {},
): Promise<Response> {
  try {
    const person = await (deps.requireUser ?? requireUser)(request.headers)
    if (person.guest) {
      return json(
        { code: 'account_required', message: 'Create a free account first.' },
        403,
      )
    }
    const body = await readBody(request, checkoutBody, MAX_BODY)
    const product = productById(body.product)
    if (!product) throw new ValidationFailedError()
    // Each pass has one currency. A page that names another is out of date or made up.
    const { currency } = product
    if (body.currency !== undefined && currencyOf(body.currency) !== currency) {
      throw new ValidationFailedError()
    }
    const base = baseUrl(deps)
    if (!base.startsWith('http')) throw new ValidationFailedError()
    // Before any order is made: with payments switched off there is nothing to record.
    secretKey(deps.env)
    // One pass at a time: a smaller one is refused before any money moves. If the
    // engine cannot say what they hold, nothing is charged.
    const current = await callEngine<{ plan: string }>(
      `/internal/admin/pass/${person.id}`,
      {
        userId: person.id,
        method: 'GET',
        fetchFn: deps.fetchFn,
        env: deps.env,
      },
    )
    if (isSmaller(product, current.plan)) {
      return json(
        {
          code: 'pass_running',
          message: 'You can buy this when your current pass ends.',
        },
        409,
      )
    }
    const promo =
      body.promo === undefined || body.promo === ''
        ? null
        : await tryPromo(body.promo, person.id, deps)
    const order = await createOrder(person, product, deps.db, promo)
    let url: string
    try {
      ;({ url } = await initializePayment(
        {
          email: person.email,
          amountMinor: order.amountMinor,
          currency: order.currency,
          reference: order.reference,
          callbackUrl: `${base}/billing/return`,
          channels: channelsFor(currency),
        },
        { fetchFn: deps.payFetch, env: deps.env },
      ))
    } catch (error) {
      // Paystack never opened a payment for it, so it is not a payment to list.
      await dropOrder(order.id, deps.db)
      postHogLog('error', 'checkout payment initialization failed', {
        plan: order.plan,
        currency: order.currency,
      })
      throw error
    }
    postHogLog('info', 'checkout started', {
      plan: order.plan,
      currency: order.currency,
    })
    track(person.id, 'checkout_started', {
      plan: order.plan,
      days: order.days,
      currency: order.currency,
      amount: order.amountMinor / 100,
      promo: promo !== null,
    })
    return json({ url, reference: order.reference })
  } catch (error) {
    return failure(error)
  }
}

/** Check a promo code before paying, so the page can show the new prices. */
export async function handlePromoCheck(
  request: Request,
  deps: BillingDeps = {},
): Promise<Response> {
  try {
    const person = await (deps.requireUser ?? requireUser)(request.headers)
    if (person.guest) {
      return json(
        { code: 'account_required', message: 'Create a free account first.' },
        403,
      )
    }
    const { code } = await readBody(request, promoBody, MAX_BODY)
    const promo = await tryPromo(code, person.id, deps)
    return json({ code: promo.code, percentOff: promo.percentOff })
  } catch (error) {
    return failure(error)
  }
}

/** The person's own payments, for the billing page. */
export async function handleOrders(
  request: Request,
  deps: BillingDeps = {},
): Promise<Response> {
  try {
    const person = await (deps.requireUser ?? requireUser)(request.headers)
    if (person.guest) return json({ orders: [] })
    return json({ orders: await ordersOf(person.id, deps.db) })
  } catch (error) {
    return failure(error)
  }
}

/** The person is back from paying: check with Paystack, and give the pass if it is paid. */
export async function handleConfirm(
  request: Request,
  deps: BillingDeps = {},
): Promise<Response> {
  try {
    const person = await (deps.requireUser ?? requireUser)(request.headers)
    const { reference } = await readBody(request, confirmBody, MAX_BODY)
    const order = await orderFor(reference, deps.db)
    // Someone else's payment looks the same as one that does not exist.
    if (!order || order.userId !== person.id) throw new NotFoundError()
    return json({ status: await fulfil(reference, deps) })
  } catch (error) {
    return failure(error)
  }
}

/** Paystack tells us a payment happened. Signed; anything else is refused. */
export async function handleWebhook(
  request: Request,
  deps: BillingDeps = {},
): Promise<Response> {
  try {
    const raw = await request.text()
    if (raw.length > MAX_BODY) return json({ code: 'too_large' }, 413)
    if (!webhookTrusted(raw, request.headers, deps.env)) {
      postHogLog('warn', 'payment webhook rejected: bad signature')
      return json({ code: 'bad_signature' }, 401)
    }
    let event: { event?: unknown; data?: { reference?: unknown } }
    try {
      event = JSON.parse(raw) as typeof event
    } catch {
      return json({ ok: true })
    }
    const reference = event.data?.reference
    if (event.event === 'charge.success' && typeof reference === 'string') {
      await fulfil(reference, deps)
    }
    return json({ ok: true })
  } catch (error) {
    // A failure we want Paystack to try again after.
    return failure(error)
  }
}
