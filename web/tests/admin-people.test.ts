import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { getDb } from '#/server/db/client'
import {
  auditLog,
  authUser,
  paymentOrder,
  role,
  staffMember,
  user,
} from '#/server/db/schema'
import { PermissionDeniedError } from '#/server/errors'
import {
  handlePeopleSearch,
  handleRetryOrder,
  handleStuckOrders,
} from '#/server/admin/people'
import { closeDb, resetData } from './helpers'

vi.mock('#/lib/auth', () => ({
  auth: { api: { getSession: async () => null } },
}))

const db = getDb()
let staffId = ''
const staff = async () => ({ id: staffId })
const denied = async () => {
  throw new PermissionDeniedError()
}
const get = (q: string) => new Request(`http://app.test/api/admin/people${q}`)
const REF = 'jm_' + 'a1'.repeat(12)

async function seedStaff() {
  const [boss] = await db
    .insert(user)
    .values({ authSubject: 'auth-boss', email: 'boss@example.com' })
    .returning()
  const [owner] = await db.select().from(role).where(eq(role.name, 'owner'))
  await db.insert(staffMember).values({ userId: boss.id, roleId: owner.id })
  staffId = boss.id
}

async function seed() {
  await seedStaff()
  await db.insert(authUser).values({
    id: 'auth-ada',
    name: 'Ada Wanjiru',
    email: 'ada@example.com',
    emailVerified: true,
  })
  const [row] = await db
    .insert(user)
    .values({ authSubject: 'auth-ada', email: 'ada@example.com' })
    .returning()
  await db.insert(paymentOrder).values({
    userId: row.id,
    email: 'ada@example.com',
    product: 'week',
    plan: 'week',
    days: 7,
    amountMinor: 24900,
    currency: 'KES',
    reference: REF,
    status: 'paid',
    paidAt: new Date(),
  })
  return row
}

beforeEach(resetData)
afterAll(closeDb)

describe('finding people', () => {
  it('refuses anyone not allowed', async () => {
    const r = await handlePeopleSearch(get('?q=ada'), { requireStaff: denied })
    expect(r.status).toBe(403)
  })

  it.each(['', 'a', 'x'.repeat(101)])('refuses a bad search %#', async (q) => {
    const r = await handlePeopleSearch(get(`?q=${q}`), {
      requireStaff: staff,
    })
    expect(r.status).toBe(422)
  })

  it('finds by part of an email or name, with payments', async () => {
    await seed()
    for (const q of ['ada@exa', 'wanjiru']) {
      const body = (await (
        await handlePeopleSearch(get(`?q=${q}`), { requireStaff: staff })
      ).json()) as {
        people: { email: string; verified: boolean; orders: unknown[] }[]
      }
      expect(body.people).toHaveLength(1)
      expect(body.people[0]).toMatchObject({
        email: 'ada@example.com',
        verified: true,
      })
      expect(body.people[0].orders).toHaveLength(1)
    }
  })

  it('treats % as plain text, not a wildcard', async () => {
    await seed()
    const body = (await (
      await handlePeopleSearch(get('?q=%25%25'), { requireStaff: staff })
    ).json()) as { people: unknown[] }
    expect(body.people).toHaveLength(0)
  })
})

describe('payments with no pass', () => {
  it('lists them, and a retry is logged', async () => {
    await seed()
    const list = (await (
      await handleStuckOrders(get(''), { requireStaff: staff })
    ).json()) as { orders: { reference: string }[] }
    expect(list.orders.map((o) => o.reference)).toEqual([REF])

    const fulfilFn = vi.fn(async () => 'granted')
    const r = await handleRetryOrder(
      new Request('http://app.test/x', {
        method: 'POST',
        body: JSON.stringify({ reference: REF }),
      }),
      { requireStaff: staff, fulfilFn },
    )
    expect(await r.json()).toEqual({ outcome: 'granted' })
    expect(fulfilFn).toHaveBeenCalledWith(REF)
    const logged = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'order.retry'))
    expect(logged).toHaveLength(1)
  })

  it('refuses a bad reference and an unknown one', async () => {
    const send = (reference: unknown) =>
      handleRetryOrder(
        new Request('http://app.test/x', {
          method: 'POST',
          body: JSON.stringify({ reference }),
        }),
        { requireStaff: staff, fulfilFn: vi.fn() },
      )
    expect((await send('nope')).status).toBe(422)
    expect((await send(REF)).status).toBe(404)
  })
})
