import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { getDb } from '#/server/db/client'
import { role, staffMember, supportTicket, user } from '#/server/db/schema'
import {
  handleMyTickets,
  handleStaffReply,
  handleStaffTickets,
  handleSupportSend,
} from '#/server/support'
import type { CurrentUser } from '#/server/identity'
import { PermissionDeniedError } from '#/server/errors'
import type { EmailMessage } from '#/server/mail'
import { closeDb, resetData } from './helpers'

vi.mock('#/lib/auth', () => ({
  auth: { api: { getSession: async () => null } },
}))

const db = getDb()
let ada: CurrentUser
let bob: CurrentUser
let staffId = ''
const as = (who: () => CurrentUser) => async () => who()
const post = (body: unknown) =>
  new Request('http://app.test/x', {
    method: 'POST',
    body: JSON.stringify(body),
  })
const get = () => new Request('http://app.test/x')
const mail = { send: vi.fn(async (_m: EmailMessage) => {}) }

async function person(sub: string, email: string) {
  const [row] = await db
    .insert(user)
    .values({ authSubject: sub, email })
    .returning()
  return { ...row, guest: false } as CurrentUser
}

beforeEach(async () => {
  await resetData()
  mail.send.mockClear()
  ada = await person('a', 'ada@example.com')
  bob = await person('b', 'bob@example.com')
  const boss = await person('s', 'boss@example.com')
  const [owner] = await db.select().from(role).where(eq(role.name, 'owner'))
  await db.insert(staffMember).values({ userId: boss.id, roleId: owner.id })
  staffId = boss.id
})
afterAll(closeDb)

const open = async (who: CurrentUser, subject = 'Payment', body = 'Help') =>
  (await (
    await handleSupportSend(post({ subject, body }), {
      requireUser: as(() => who),
    })
  ).json()) as { id: string }

describe('support from the person', () => {
  it('opens a ticket and shows it only to its owner', async () => {
    const { id } = await open(ada)
    const mine = (await (
      await handleMyTickets(get(), { requireUser: as(() => ada) })
    ).json()) as { tickets: { id: string; messages: unknown[] }[] }
    expect(mine.tickets.map((t) => t.id)).toEqual([id])
    expect(mine.tickets[0].messages).toHaveLength(1)
    const theirs = (await (
      await handleMyTickets(get(), { requireUser: as(() => bob) })
    ).json()) as { tickets: unknown[] }
    expect(theirs.tickets).toHaveLength(0)
  })

  it('will not add to someone else’s ticket', async () => {
    const { id } = await open(ada)
    const r = await handleSupportSend(post({ ticketId: id, body: 'hi' }), {
      requireUser: as(() => bob),
    })
    expect(r.status).toBe(404)
  })

  it('refuses guests, empty and oversized messages', async () => {
    const guest = { ...ada, guest: true } as CurrentUser
    const send = (body: unknown, who = ada) =>
      handleSupportSend(post(body), { requireUser: as(() => who) })
    expect((await send({ subject: 's', body: 'b' }, guest)).status).toBe(403)
    expect((await send({ subject: 's', body: ' ' })).status).toBe(422)
    expect((await send({ subject: 's', body: 'x'.repeat(4001) })).status).toBe(
      422,
    )
    expect((await send({ body: 'no subject' })).status).toBe(422)
  })

  it('limits how many new tickets an hour', async () => {
    for (let i = 0; i < 5; i++) await open(ada, `s${i}`)
    const r = await handleSupportSend(
      post({ subject: 'one more', body: 'b' }),
      {
        requireUser: as(() => ada),
      },
    )
    expect(r.status).toBe(429)
  })

  it('reopens a ticket when the person writes back', async () => {
    const { id } = await open(ada)
    await db
      .update(supportTicket)
      .set({ status: 'answered' })
      .where(eq(supportTicket.id, id))
    await handleSupportSend(post({ ticketId: id, body: 'still broken' }), {
      requireUser: as(() => ada),
    })
    const [t] = await db
      .select()
      .from(supportTicket)
      .where(eq(supportTicket.id, id))
    expect(t.status).toBe('open')
  })
})

describe('support from staff', () => {
  const staff = async () => ({ id: staffId })

  it('refuses people without the permission', async () => {
    const denied = async () => {
      throw new PermissionDeniedError()
    }
    expect(
      (await handleStaffTickets(get(), { requireStaff: denied })).status,
    ).toBe(403)
    expect(
      (
        await handleStaffReply(post({ ticketId: 'x', body: 'y' }), {
          requireStaff: denied,
        })
      ).status,
    ).toBe(403)
  })

  it('answers, emails the person, and closes', async () => {
    const { id } = await open(ada, 'Payment')
    const list = (await (
      await handleStaffTickets(get(), { requireStaff: staff })
    ).json()) as { tickets: { id: string; email: string }[] }
    expect(list.tickets[0]).toMatchObject({ id, email: 'ada@example.com' })

    const r = await handleStaffReply(post({ ticketId: id, body: 'Sorted.' }), {
      requireStaff: staff,
      notify: mail,
    })
    expect(await r.json()).toEqual({ status: 'answered' })
    expect(mail.send).toHaveBeenCalledTimes(1)
    expect(mail.send.mock.calls[0][0]).toMatchObject({
      to: 'ada@example.com',
      subject: 'Re: Payment',
    })

    await handleStaffReply(post({ ticketId: id, close: true }), {
      requireStaff: staff,
      notify: mail,
    })
    const gone = (await (
      await handleStaffTickets(get(), { requireStaff: staff })
    ).json()) as { tickets: unknown[] }
    expect(gone.tickets).toHaveLength(0)
  })

  it('refuses an empty answer and an unknown ticket', async () => {
    const { id } = await open(ada)
    expect(
      (await handleStaffReply(post({ ticketId: id }), { requireStaff: staff }))
        .status,
    ).toBe(422)
    expect(
      (
        await handleStaffReply(
          post({ ticketId: '3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44', body: 'x' }),
          { requireStaff: staff },
        )
      ).status,
    ).toBe(404)
  })
})
