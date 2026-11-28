import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb } from '#/server/db/client'
import { paymentOrder, promoCode, referral, user } from '#/server/db/schema'
import { handleCheckout, handlePromoCheck } from '#/server/billing/http'
import { createOrder, fulfil } from '#/server/billing/orders'
import { cleanCode } from '#/server/billing/promos'
import { handlePromoCreate, handlePromoToggle } from '#/server/admin/promos'
import { claimReferral, cleanRef, referralCodeFor } from '#/server/referrals'
import { discounted, money, productById } from '#/lib/pricing'
import { createRateLimiter } from '#/server/rate-limit'
import type { EmailMessage } from '#/server/mail'
import { closeDb, resetData } from './helpers'

const db = getDb()
const env = {
  PAYSTACK_SECRET_KEY: 'sk_test_unit_secret',
  ENGINE_URL: 'http://engine.test:8000',
  ENGINE_TOKEN: 'a-very-secret-engine-token-of-sufficient-length',
  PUBLIC_URL: 'https://jobmigo.test',
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })
const starter = productById('starter')!
const pro30 = productById('pro30')!

async function person(email: string, createdAt = new Date()) {
  const [row] = await db
    .insert(user)
    .values({ authSubject: `s-${email}`, email, createdAt })
    .returning()
  return row
}

const checkout = (body: unknown, who: { id: string; email: string }) => {
  const payFetch = vi.fn(async (_url: string, _init: RequestInit) =>
    reply({
      status: true,
      data: { authorization_url: 'https://checkout.paystack.com/x' },
    }),
  )
  const response = handleCheckout(
    new Request('http://x.test', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
    {
      env,
      db,
      payFetch,
      fetchFn: async () => reply({ plan: 'free', until: null }),
      requireUser: async () => ({ ...who, guest: false }) as never,
      promoLimiter: createRateLimiter({ max: 100, windowMs: 1000 }),
    },
  )
  return { response, payFetch }
}

const paid = (order: {
  reference: string
  amountMinor: number
  currency: string
}) =>
  reply({
    status: true,
    data: {
      status: 'success',
      reference: order.reference,
      amount: order.amountMinor,
      currency: order.currency,
      id: 1,
    },
  })

beforeEach(resetData)
afterAll(closeDb)

describe('prices after a code', () => {
  it('rounds shillings to a shilling and dollars to a cent', () => {
    expect(discounted(69900, 20, 'KES')).toBe(55900)
    expect(discounted(1200, 20, 'USD')).toBe(960)
    expect(money(9.6, 'USD')).toBe('$9.60')
    expect(money(12, 'USD')).toBe('$12')
  })

  it('reads codes as people type them', () => {
    expect(cleanCode(' launch-20 ')).toBe('LAUNCH-20')
    expect(cleanCode('a')).toBeNull()
    expect(cleanCode('drop table')).toBeNull()
    expect(cleanRef('abcd2345')).toBe('ABCD2345')
    expect(cleanRef('ABCD0O1I')).toBeNull()
  })
})

describe('promo codes at checkout', () => {
  it('charges the lower price and keeps the code on the order', async () => {
    const ada = await person('ada@example.com')
    await db.insert(promoCode).values({ code: 'LAUNCH20', percentOff: 20 })
    const { response, payFetch } = checkout(
      { product: 'kepro', promo: 'launch20' },
      ada,
    )
    expect((await response).status).toBe(200)
    const sent = JSON.parse(String(payFetch.mock.calls[0][1].body))
    expect(sent.amount).toBe(55900)
    const [order] = await db.select().from(paymentOrder)
    expect(order).toMatchObject({
      amountMinor: 55900,
      promoCode: 'LAUNCH20',
      discountMinor: 14000,
    })
  })

  it('refuses a code that is unknown, off, past its date or used up', async () => {
    const ada = await person('ada@example.com')
    await db.insert(promoCode).values([
      { code: 'OFF10', percentOff: 10, active: false },
      { code: 'OLD10', percentOff: 10, expiresAt: new Date(Date.now() - 1000) },
      { code: 'FULL10', percentOff: 10, maxUses: 2, usedCount: 2 },
    ])
    for (const promo of ['NOPE', 'OFF10', 'OLD10', 'FULL10']) {
      const { response, payFetch } = checkout(
        { product: 'starter', promo },
        ada,
      )
      const result = await response
      expect(result.status).toBe(422)
      expect(await result.json()).toMatchObject({ code: 'promo_invalid' })
      expect(payFetch).not.toHaveBeenCalled()
    }
    expect(await db.select().from(paymentOrder)).toHaveLength(0)
  })

  it('counts a use only when the payment goes through, once per person', async () => {
    const ada = await person('ada@example.com')
    await db.insert(promoCode).values({ code: 'ONCE', percentOff: 50 })
    const promo = { code: 'ONCE', percentOff: 50 }
    const order = await createOrder(ada, starter, db, promo)
    expect(order.amountMinor).toBe(7400) // 149 / 2 = 74.5, rounded down
    const [before] = await db.select().from(promoCode)
    expect(before.usedCount).toBe(0)
    const fetchFn = vi.fn(async () => reply({ plan: 'week', until: null }))
    const outcome = await fulfil(order.reference, {
      db,
      env,
      fetchFn,
      payFetch: async () => paid(order),
      mail: { send: vi.fn(async (_m: EmailMessage) => {}) },
    })
    expect(outcome).toBe('granted')
    const [after] = await db.select().from(promoCode)
    expect(after.usedCount).toBe(1)
    const again = checkout({ product: 'starter', promo: 'ONCE' }, ada)
    expect((await again.response).status).toBe(422)
  })

  it('checks a code before paying, and slows down guessing', async () => {
    const ada = await person('ada@example.com')
    await db.insert(promoCode).values({ code: 'HELLO', percentOff: 15 })
    const promoLimiter = createRateLimiter({ max: 1, windowMs: 60_000 })
    const ask = (code: string) =>
      handlePromoCheck(
        new Request('http://x.test', {
          method: 'POST',
          body: JSON.stringify({ code }),
        }),
        {
          db,
          promoLimiter,
          requireUser: async () => ({ ...ada, guest: false }),
        },
      )
    const ok = await ask('hello')
    expect(await ok.json()).toEqual({ code: 'HELLO', percentOff: 15 })
    expect((await ask('hello')).status).toBe(429)
  })
})

describe('staff promo codes', () => {
  const deps = {
    db,
    requireStaff: async () => ({ id: 'staff' }),
    record: vi.fn(async () => undefined),
  }
  const post = (body: unknown, method = 'POST') =>
    new Request('http://x.test', { method, body: JSON.stringify(body) })

  it('makes a code once, logs it, and can switch it off', async () => {
    const body = {
      code: 'meetup',
      percentOff: 25,
      maxUses: 30,
      days: 14,
      note: 'Nairobi meetup',
      reason: 'Talk on Thursday',
    }
    const made = await handlePromoCreate(post(body), deps)
    expect(made.status).toBe(201)
    expect(await made.json()).toMatchObject({ code: 'MEETUP', percentOff: 25 })
    expect((await handlePromoCreate(post(body), deps)).status).toBe(409)
    expect(deps.record).toHaveBeenCalledTimes(1)
    const off = await handlePromoToggle(
      post({ code: 'MEETUP', active: false, reason: 'Over' }, 'PATCH'),
      deps,
    )
    expect(await off.json()).toMatchObject({ active: false })
  })

  it('refuses a share over 90%, a bad code, or no reason', async () => {
    for (const body of [
      { code: 'FREE', percentOff: 100, reason: 'x' },
      { code: 'A', percentOff: 10, reason: 'x' },
      { code: 'FINE', percentOff: 10, reason: ' ' },
    ]) {
      expect((await handlePromoCreate(post(body), deps)).status).toBe(422)
    }
  })
})

describe('invites', () => {
  it('gives each person one lasting code', async () => {
    const ada = await person('ada@example.com')
    const code = await referralCodeFor(ada.id, db)
    expect(cleanRef(code)).toBe(code)
    expect(await referralCodeFor(ada.id, db)).toBe(code)
  })

  it('records a new account from a link, once, and never your own', async () => {
    const ada = await person('ada@example.com')
    const code = await referralCodeFor(ada.id, db)
    const bea = await person('bea@example.com')
    const old = await person(
      'old@example.com',
      new Date(Date.now() - 30 * 86_400_000),
    )
    expect(await claimReferral(ada, code, db)).toBe('ignored')
    expect(await claimReferral(old, code, db)).toBe('ignored')
    expect(await claimReferral(bea, 'ZZZZZZZZ', db)).toBe('ignored')
    expect(await claimReferral(bea, code.toLowerCase(), db)).toBe('claimed')
    expect(await claimReferral(bea, code, db)).toBe('ignored')
    expect(await db.select().from(referral)).toHaveLength(1)
  })

  it('adds days to both when the friend pays for the first time, once', async () => {
    const ada = await person('ada@example.com')
    const bea = await person('bea@example.com')
    await claimReferral(bea, await referralCodeFor(ada.id, db), db)
    const fetchFn = vi.fn(async (_url: string, init: RequestInit) =>
      reply(
        init.method === 'GET'
          ? { plan: 'free', until: null }
          : { plan: 'pro', until: null },
      ),
    )
    const mail = { send: vi.fn(async (_m: EmailMessage) => {}) }
    const buy = async () => {
      const order = await createOrder(bea, pro30, db)
      return fulfil(order.reference, {
        db,
        env,
        fetchFn,
        mail,
        payFetch: async () => paid(order),
      })
    }
    expect(await buy()).toBe('granted')
    const calls = fetchFn.mock.calls.map(([url, init]) => [
      String(url).replace(env.ENGINE_URL, ''),
      init.method,
      init.body ? JSON.parse(String(init.body)) : null,
    ])
    expect(calls).toEqual([
      [
        `/internal/admin/pass/${bea.id}`,
        'PUT',
        { plan: 'pro', days: 30, paid: true },
      ],
      [`/internal/admin/pass/${bea.id}`, 'PUT', { plan: 'pro', days: 7 }],
      [`/internal/admin/pass/${ada.id}`, 'GET', null],
      [`/internal/admin/pass/${ada.id}`, 'PUT', { plan: 'week', days: 7 }],
    ])
    const sentTo = mail.send.mock.calls.map(([m]) => m.to)
    expect(sentTo).toEqual(['bea@example.com', 'ada@example.com'])
    const [row] = await db
      .select()
      .from(referral)
      .where(eq(referral.referredId, bea.id))
    expect(row.rewardedAt).not.toBeNull()

    fetchFn.mockClear()
    expect(await buy()).toBe('granted')
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('gives an inviter without a pass the smallest one in the friend’s currency', async () => {
    const ada = await person('ada@example.com')
    const bea = await person('bea@example.com')
    await claimReferral(bea, await referralCodeFor(ada.id, db), db)
    const fetchFn = vi.fn(async (_url: string, init: RequestInit) =>
      reply({
        plan: init.method === 'GET' ? 'free' : 'starter',
        until: null,
      }),
    )
    const order = await createOrder(bea, starter, db)
    await fulfil(order.reference, {
      db,
      env,
      fetchFn,
      mail: { send: vi.fn(async (_m: EmailMessage) => {}) },
      payFetch: async () => paid(order),
    })
    const last = fetchFn.mock.calls.at(-1)!
    expect(String(last[0])).toContain(ada.id)
    expect(JSON.parse(String(last[1].body))).toEqual({
      plan: 'starter',
      days: 7,
    })
  })
})
