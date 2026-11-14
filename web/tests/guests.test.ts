import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb } from '#/server/db/client'
import { authUser, user } from '#/server/db/schema'
import { GUEST_LIFETIME_MS, linkGuest, sweepGuests } from '#/server/guests'
import { guestHeaders } from '#/server/identity'
import { closeDb, resetData } from './helpers'

const db = getDb()
const NOW = new Date('2026-11-14T12:00:00Z')
const old = new Date(NOW.getTime() - GUEST_LIFETIME_MS - 60_000)
const recent = new Date(NOW.getTime() - 60_000)

async function makeGuest(id: string, when: Date, anonymous = true) {
  await db.insert(authUser).values({
    id,
    name: 'Anonymous',
    email: `${id}@anonymous.placeholder.invalid`,
    isAnonymous: anonymous,
    createdAt: when,
    updatedAt: when,
  })
  const [row] = await db
    .insert(user)
    .values({
      authSubject: id,
      email: `${id}@anonymous.placeholder.invalid`,
      displayName: null,
    })
    .returning()
  return row as typeof row & object
}

beforeEach(resetData)
afterAll(closeDb)

describe('linking a guest to a new login', () => {
  it('keeps the same app user, so the work stays with the person', async () => {
    const guest = await makeGuest('ba_guest_1', recent)
    const remove = vi.fn(async () => undefined)
    const result = await linkGuest(
      'ba_guest_1',
      { id: 'ba_new_1', email: 'Sam@Example.COM', name: 'Sam' },
      db,
      remove,
    )
    expect(result).toBe('moved')
    expect(remove).not.toHaveBeenCalled()
    const [row] = await db.select().from(user).where(eq(user.id, guest.id))
    expect(row.authSubject).toBe('ba_new_1')
    expect(row.email).toBe('sam@example.com')
    expect(row.displayName).toBe('Sam')
  })

  it('removes the guest instead when the login already had an account', async () => {
    const guest = await makeGuest('ba_guest_2', recent)
    const [member] = await db
      .insert(user)
      .values({ authSubject: 'ba_member', email: 'member@example.com' })
      .returning()
    const remove = vi.fn(async () => undefined)
    const result = await linkGuest(
      'ba_guest_2',
      { id: 'ba_member', email: 'member@example.com', name: 'M' },
      db,
      remove,
    )
    expect(result).toBe('removed')
    expect(remove).toHaveBeenCalledExactlyOnceWith(guest.id)
    const left = await db.select().from(user)
    expect(left.map((r) => r.id)).toEqual([member.id])
  })

  it('does nothing for a guest who never used the app', async () => {
    const remove = vi.fn(async () => undefined)
    expect(
      await linkGuest(
        'ba_none',
        { id: 'x', email: 'a@b.co', name: '' },
        db,
        remove,
      ),
    ).toBe('nothing')
    expect(remove).not.toHaveBeenCalled()
  })
})

describe('sweeping old guests', () => {
  it('removes only guests whose day is over, and their data first', async () => {
    const stale = await makeGuest('ba_old', old)
    await makeGuest('ba_recent', recent)
    await makeGuest('ba_member_old', old, false)
    const removed: string[] = []
    const count = await sweepGuests(NOW, db, async (id) => {
      removed.push(id)
    })
    expect(count).toBe(1)
    expect(removed).toEqual([stale.id])
    const logins = await db.select({ id: authUser.id }).from(authUser)
    expect(logins.map((l) => l.id).sort()).toEqual([
      'ba_member_old',
      'ba_recent',
    ])
    const rows = await db.select({ s: user.authSubject }).from(user)
    expect(rows.map((r) => r.s).sort()).toEqual(['ba_member_old', 'ba_recent'])
  })

  it('leaves a guest for next time when the engine fails, and carries on', async () => {
    const first = await makeGuest('ba_a', old)
    const second = await makeGuest('ba_b', old)
    const count = await sweepGuests(NOW, db, async (id) => {
      if (id === first.id) throw new Error('storage down with secret text')
    })
    expect(count).toBe(1)
    const rows = await db.select({ id: user.id }).from(user)
    expect(rows.map((r) => r.id)).toEqual([first.id])
    expect(rows.some((r) => r.id === second.id)).toBe(false)
  })
})

describe('the guest marker', () => {
  it('is set only for a guest, and never anything else', () => {
    expect(guestHeaders({ guest: true })).toEqual({ 'x-jobmigo-guest': '1' })
    expect(guestHeaders({ guest: false })).toBeUndefined()
    expect(guestHeaders({})).toBeUndefined()
  })
})
