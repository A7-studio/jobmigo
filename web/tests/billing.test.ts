import { createHmac } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb } from '#/server/db/client'
import { paymentOrder } from '#/server/db/schema'
import {
  handleCheckout,
  handleConfirm,
  handleOrders,
  handleWebhook,
} from '#/server/billing/http'
import { createOrder, fulfil } from '#/server/billing/orders'
import { signatureValid, webhookTrusted } from '#/server/billing/paystack'
import { productById } from '#/lib/pricing'
import type { EmailMessage } from '#/server/mail'
import { closeDb, resetData } from './helpers'

const db = getDb()
const SECRET = 'sk_test_unit_secret'
const TOKEN = 'a-very-secret-engine-token-of-sufficient-length'
const env = {
  PAYSTACK_SECRET_KEY: SECRET,
  ENGINE_URL: 'http://engine.test:8000',
  ENGINE_TOKEN: TOKEN,
  PUBLIC_URL: 'https://jobmigo.test',
}
const PERSON = {
  id: '3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44',
  email: 'ada@example.com',
}
const asPerson =
  (guest = false) =>
  async () =>
    ({ ...PERSON, guest }) as never
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })
const sign = (raw: string) =>
  createHmac('sha512', SECRET).update(raw).digest('hex')

const starter = productById('starter')!

/** The engine's answer to "what pass do they hold". */
const holding = (plan = 'free') =>
  vi.fn(async (_url: string, _init: RequestInit) =>
    reply({ plan, until: null }),
  )
const paid = (order: { reference: string; amountMinor: number }, over = {}) =>
  reply({
    status: true,
    data: {
      status: 'success',
      reference: order.reference,
      amount: order.amountMinor,
      currency: 'KES',
      id: 987,
      ...over,
    },
  })

beforeEach(resetData)
afterAll(closeDb)

describe('webhook signature', () => {
  it('accepts the right signature and nothing else', () => {
    const raw = '{"event":"charge.success"}'
    expect(signatureValid(raw, sign(raw), env)).toBe(true)
    expect(signatureValid(raw, sign(raw + ' '), env)).toBe(false)
    expect(signatureValid(raw, null, env)).toBe(false)
    expect(signatureValid(raw, 'abc', env)).toBe(false)
  })
})

describe('webhook signing secret', () => {
  const raw = '{"event":"charge.success"}'
  const now = 1_760_270_400_000
  const whsec = 'whsec_unit_secret'
  const restricted = {
    PAYSTACK_SECRET_KEY: 'rk_test_unit_key',
    PAYSTACK_WEBHOOK_SECRET: whsec,
  }
  const header = (secret = whsec, t = now / 1000) => ({
    'paystack-signature': `t=${t},v1=whk_1:${createHmac('sha512', secret)
      .update(`${t}.${raw}`)
      .digest('hex')}`,
  })
  const trusted = (
    headers: Record<string, string>,
    settings: Record<string, string> = restricted,
    body = raw,
  ) => webhookTrusted(body, new Headers(headers), settings, now)

  it('trusts Paystack-Signature made with the signing secret', () => {
    expect(trusted(header())).toBe(true)
  })

  it('refuses a wrong secret, a changed body or an old timestamp', () => {
    expect(trusted(header('whsec_other'))).toBe(false)
    expect(trusted(header(), restricted, raw + ' ')).toBe(false)
    expect(trusted(header(whsec, now / 1000 - 301))).toBe(false)
  })

  it('never trusts the old header signed with a restricted key', () => {
    const forged = createHmac('sha512', 'rk_test_unit_key')
      .update(raw)
      .digest('hex')
    expect(trusted({ 'x-paystack-signature': forged })).toBe(false)
  })

  it('still trusts the old header with a full secret key', () => {
    expect(trusted({ 'x-paystack-signature': sign(raw) }, env)).toBe(true)
  })
})

describe('checkout', () => {
  it('refuses a guest', async () => {
    const response = await handleCheckout(
      new Request('http://x.test', {
        method: 'POST',
        body: JSON.stringify({ product: 'pro30' }),
      }),
      { env, requireUser: asPerson(true), payFetch: vi.fn() },
    )
    expect(response.status).toBe(403)
  })

  it('refuses a product we do not sell and a price the client picked', async () => {
    const payFetch = vi.fn()
    for (const body of [{ product: 'gold' }, { kes: 1, product: 'x' }, {}]) {
      const response = await handleCheckout(
        new Request('http://x.test', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
        { env, requireUser: asPerson(), payFetch },
      )
      expect(response.status).toBe(422)
    }
    expect(payFetch).not.toHaveBeenCalled()
  })

  it('charges our price, in cents, and keeps the order', async () => {
    const payFetch = vi.fn(async (_url: string, _init: RequestInit) =>
      reply({
        status: true,
        data: { authorization_url: 'https://checkout.paystack.com/abc' },
      }),
    )
    const response = await handleCheckout(
      new Request('http://x.test', {
        method: 'POST',
        body: JSON.stringify({ product: 'kepro', amount: 1 }),
      }),
      { env, requireUser: asPerson(), payFetch, db, fetchFn: holding() },
    )
    expect(response.status).toBe(200)
    const sent = JSON.parse(String(payFetch.mock.calls[0][1].body))
    expect(sent).toMatchObject({
      amount: 69900,
      currency: 'KES',
      email: PERSON.email,
      callback_url: 'https://jobmigo.test/billing/return',
    })
    const rows = await db.select().from(paymentOrder)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      status: 'pending',
      plan: 'ke_pro',
      days: 30,
    })
    expect(sent.channels).toEqual(['mobile_money'])
    expect(sent.reference).toBe(rows[0].reference)
  })

  it('charges dollars by card alone when the person pays in dollars', async () => {
    const payFetch = vi.fn(async (_url: string, _init: RequestInit) =>
      reply({
        status: true,
        data: { authorization_url: 'https://checkout.paystack.com/usd' },
      }),
    )
    const response = await handleCheckout(
      new Request('http://x.test', {
        method: 'POST',
        body: JSON.stringify({ product: 'pro30', currency: 'USD' }),
      }),
      { env, requireUser: asPerson(), payFetch, db, fetchFn: holding() },
    )
    expect(response.status).toBe(200)
    const sent = JSON.parse(String(payFetch.mock.calls[0][1].body))
    expect(sent).toMatchObject({
      amount: 1200,
      currency: 'USD',
      channels: ['card'],
    })
    const rows = await db.select().from(paymentOrder)
    expect(rows[0]).toMatchObject({ amountMinor: 1200, currency: 'USD' })
  })

  const buy = async (
    body: object,
    fetchFn: (url: string, init: RequestInit) => Promise<Response>,
  ) => {
    const payFetch = vi.fn(async (_url: string, _init: RequestInit) =>
      reply({
        status: true,
        data: { authorization_url: 'https://checkout.paystack.com/kes' },
      }),
    )
    const response = await handleCheckout(
      new Request('http://x.test', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
      { env, requireUser: asPerson(), payFetch, db, fetchFn },
    )
    return { response, payFetch }
  }

  it('sells each pass in its own currency only', async () => {
    for (const body of [
      { product: 'starter', currency: 'USD' },
      { product: 'week', currency: 'KES' },
      { product: 'week', currency: 'EUR' },
    ]) {
      const { response, payFetch } = await buy(body, holding())
      expect(response.status).toBe(422)
      expect(payFetch).not.toHaveBeenCalled()
    }
    const { payFetch } = await buy({ product: 'starter' }, holding())
    expect(JSON.parse(String(payFetch.mock.calls[0][1].body))).toMatchObject({
      amount: 14900,
      currency: 'KES',
      channels: ['mobile_money'],
    })
  })

  it('refuses a smaller pass than the running one before any money moves', async () => {
    const fetchFn = holding('ke_pro')
    const { response, payFetch } = await buy({ product: 'starter' }, fetchFn)
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 'pass_running' })
    expect(payFetch).not.toHaveBeenCalled()
    expect(await db.select().from(paymentOrder)).toEqual([])
    expect(String(fetchFn.mock.calls[0][0])).toContain(
      `/internal/admin/pass/${PERSON.id}`,
    )
  })

  it('sells the same pass again and a bigger one', async () => {
    for (const [held, product] of [
      ['starter', 'starter'],
      ['starter', 'plus'],
      ['ke_pro', 'pro30'],
    ]) {
      const { response } = await buy({ product }, holding(held))
      expect(response.status).toBe(200)
    }
  })

  it('charges nothing when it cannot tell what pass they hold', async () => {
    const down = vi.fn(async () => reply({ code: 'unavailable' }, 503))
    const { response, payFetch } = await buy({ product: 'starter' }, down)
    expect(response.status).toBeGreaterThanOrEqual(500)
    expect(payFetch).not.toHaveBeenCalled()
    expect(await db.select().from(paymentOrder)).toEqual([])
  })

  it('says payments are not on when no key is set', async () => {
    const response = await handleCheckout(
      new Request('http://x.test', {
        method: 'POST',
        body: JSON.stringify({ product: 'pro30' }),
      }),
      { env: { ...env, PAYSTACK_SECRET_KEY: '' }, requireUser: asPerson(), db },
    )
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({
      code: 'billing_not_configured',
    })
    expect(await db.select().from(paymentOrder)).toEqual([])
  })

  it('leaves no order behind when Paystack will not open a payment', async () => {
    const response = await handleCheckout(
      new Request('http://x.test', {
        method: 'POST',
        body: JSON.stringify({ product: 'pro30' }),
      }),
      {
        env,
        requireUser: asPerson(),
        db,
        fetchFn: holding(),
        payFetch: vi.fn(async () => reply({ status: false }, 400)),
      },
    )
    expect(response.status).toBeGreaterThanOrEqual(400)
    expect(await db.select().from(paymentOrder)).toEqual([])
  })
})

describe('turning a payment into a pass', () => {
  it('gives the pass once, however many times it is told', async () => {
    const order = await createOrder(PERSON, starter, db)
    const fetchFn = vi.fn(async (_url: string, _init: RequestInit) =>
      reply({ plan: 'starter', until: null }),
    )
    const payFetch = vi.fn(async () => paid(order))
    const mail = { send: vi.fn(async (_m: EmailMessage) => {}) }
    const deps = { db, env, fetchFn, payFetch, mail }
    expect(await fulfil(order.reference, deps)).toBe('granted')
    expect(await fulfil(order.reference, deps)).toBe('granted')
    await Promise.all([
      fulfil(order.reference, deps),
      fulfil(order.reference, deps),
    ])
    expect(fetchFn).toHaveBeenCalledTimes(1)
    // One receipt, to the payer, quoting the reference.
    expect(mail.send).toHaveBeenCalledTimes(1)
    expect(mail.send.mock.calls[0][0]).toMatchObject({
      to: PERSON.email,
      subject: expect.stringContaining('Starter') as string,
      text: expect.stringContaining(order.reference) as string,
    })
    const put = fetchFn.mock.calls[0]
    expect(String(put[0])).toContain(`/internal/admin/pass/${PERSON.id}`)
    expect(JSON.parse(String(put[1].body))).toEqual({
      plan: 'starter',
      days: 30,
      paid: true,
    })
  })

  it('gives nothing when the amount or currency is not ours', async () => {
    for (const over of [{ amount: 100 }, { currency: 'USD' }]) {
      const order = await createOrder(PERSON, starter, db)
      const fetchFn = vi.fn()
      const outcome = await fulfil(order.reference, {
        db,
        env,
        fetchFn,
        payFetch: async () => paid(order, over),
      })
      expect(outcome).toBe('failed')
      expect(fetchFn).not.toHaveBeenCalled()
    }
  })

  it('waits while Paystack says the payment is not done', async () => {
    const order = await createOrder(PERSON, starter, db)
    const fetchFn = vi.fn()
    const outcome = await fulfil(order.reference, {
      db,
      env,
      fetchFn,
      payFetch: async () => paid(order, { status: 'abandoned' }),
    })
    expect(outcome).toBe('pending')
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('receipts what the engine did with a smaller pass paid over a bigger one', async () => {
    const order = await createOrder(PERSON, starter, db)
    const mail = { send: vi.fn(async (_m: EmailMessage) => {}) }
    await fulfil(order.reference, {
      db,
      env,
      mail,
      fetchFn: async () =>
        reply({ plan: 'ke_pro', until: '2027-01-04T09:00:00Z' }),
      payFetch: async () => paid(order),
    })
    const [sent] = mail.send.mock.calls[0]
    expect(sent.text).toContain('You already had a Pro pass')
    expect(sent.text).toContain('4 January 2027')
    expect(sent.text).not.toContain('Starter pass is on')
  })

  it('still sends the receipt when the time zone cannot be read', async () => {
    const order = await createOrder(PERSON, starter, db)
    const mail = { send: vi.fn(async (_m: EmailMessage) => {}) }
    let failed = 0
    // The same database, except that reading a person's time zone fails.
    const broken = new Proxy(db, {
      get(target, key) {
        if (key === 'select') {
          return (fields?: Record<string, never>) => {
            if (fields && 'timezone' in fields) {
              failed += 1
              throw new Error('the database went away')
            }
            return fields ? target.select(fields) : target.select()
          }
        }
        const value: unknown = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    const outcome = await fulfil(order.reference, {
      db: broken,
      env,
      mail,
      // 22:00 UTC is already the next day in Nairobi, the zone used instead.
      fetchFn: async () =>
        reply({ plan: 'starter', until: '2027-01-04T22:00:00Z' }),
      payFetch: async () => paid(order),
    })
    expect(failed).toBe(1)
    expect(outcome).toBe('granted')
    expect(mail.send).toHaveBeenCalledTimes(1)
    expect(mail.send.mock.calls[0][0].text).toContain('5 January 2027')
  })

  it('keeps a paid order for a person to see when the pass could not be given', async () => {
    const order = await createOrder(PERSON, starter, db)
    const outcome = await fulfil(order.reference, {
      db,
      env,
      fetchFn: async () => reply({ code: 'boom' }, 500),
      payFetch: async () => paid(order),
    })
    expect(outcome).toBe('paid')
    const [row] = await db
      .select()
      .from(paymentOrder)
      .where(eq(paymentOrder.id, order.id))
    expect(row).toMatchObject({ status: 'paid', grantedAt: null })
  })

  it('knows nothing about a reference it did not make', async () => {
    expect(await fulfil('jm_nope', { db, env })).toBe('unknown')
  })
})

describe('confirm and webhook', () => {
  it("never shows or confirms someone else's payment", async () => {
    const order = await createOrder(
      { id: '9f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a99', email: 'b@example.com' },
      starter,
      db,
    )
    const response = await handleConfirm(
      new Request('http://x.test', {
        method: 'POST',
        body: JSON.stringify({ reference: order.reference }),
      }),
      { env, requireUser: asPerson(), db, payFetch: vi.fn() },
    )
    expect(response.status).toBe(404)
  })

  it('refuses an unsigned or wrongly signed webhook', async () => {
    const raw = JSON.stringify({
      event: 'charge.success',
      data: { reference: 'jm_x' },
    })
    for (const headers of [
      {} as Record<string, string>,
      { 'x-paystack-signature': 'deadbeef' },
    ]) {
      const response = await handleWebhook(
        new Request('http://x.test', { method: 'POST', body: raw, headers }),
        { env, db },
      )
      expect(response.status).toBe(401)
    }
  })

  it('gives the pass on a signed charge.success, after checking with Paystack', async () => {
    const order = await createOrder(PERSON, starter, db)
    const raw = JSON.stringify({
      event: 'charge.success',
      data: { reference: order.reference },
    })
    const fetchFn = vi.fn(async (_url: string, _init: RequestInit) =>
      reply({ plan: 'starter', until: null }),
    )
    const response = await handleWebhook(
      new Request('http://x.test', {
        method: 'POST',
        body: raw,
        headers: { 'x-paystack-signature': sign(raw) },
      }),
      { env, db, fetchFn, payFetch: async () => paid(order) },
    )
    expect(response.status).toBe(200)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })
})

describe('payment history', () => {
  it('lists only the person’s own finished or recent payments', async () => {
    const mine = await createOrder(PERSON, starter, db)
    const old = await createOrder(PERSON, starter, db)
    await db
      .update(paymentOrder)
      .set({ createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000) })
      .where(eq(paymentOrder.reference, old.reference))
    const failed = await createOrder(PERSON, starter, db)
    await db
      .update(paymentOrder)
      .set({
        status: 'failed',
        createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
      })
      .where(eq(paymentOrder.reference, failed.reference))
    await createOrder(
      { id: '9f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a99', email: 'b@example.com' },
      starter,
      db,
    )
    const response = await handleOrders(new Request('http://x.test'), {
      env,
      requireUser: asPerson(),
      db,
    })
    expect(response.status).toBe(200)
    const { orders } = (await response.json()) as {
      orders: { reference: string; status: string }[]
    }
    expect(orders.map((o) => o.reference)).toEqual([
      mine.reference,
      failed.reference,
    ])
  })

  it('gives a guest an empty list', async () => {
    await createOrder(PERSON, starter, db)
    const response = await handleOrders(new Request('http://x.test'), {
      env,
      requireUser: asPerson(true),
      db,
    })
    expect(await response.json()).toEqual({ orders: [] })
  })
})
