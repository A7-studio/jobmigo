import { eq, and, lt } from 'drizzle-orm'
import { getDb } from './db/client'
import type { Db } from './db/client'
import { authUser, user } from './db/schema'
import { callEngine } from './engine/client'

/** A guest's work is kept for a day, then removed. */
export const GUEST_LIFETIME_MS = 24 * 60 * 60 * 1000
const SWEEP_AT_MOST = 20

type Removal = (userId: string) => Promise<void>

/** Ask the engine to remove everything it holds for one person, files included. */
const removeFromEngine: Removal = async (userId) => {
  await callEngine('/internal/account', { userId, method: 'DELETE' })
}

/**
 * A guest signed up or signed in. If they made a new account, the work they did keeps its
 * owner: the same app user now belongs to the new login. If they signed in to an account
 * that already existed, the two are not merged, and the guest's work is removed.
 */
export async function linkGuest(
  anonymousId: string,
  newUser: { id: string; email: string; name: string },
  db: Db = getDb(),
  remove: Removal = removeFromEngine,
): Promise<'moved' | 'removed' | 'nothing'> {
  const guest = (
    await db.select().from(user).where(eq(user.authSubject, anonymousId))
  ).at(0)
  if (!guest) return 'nothing'
  const existing = (
    await db.select().from(user).where(eq(user.authSubject, newUser.id))
  ).at(0)
  if (existing) {
    await remove(guest.id)
    await db.delete(user).where(eq(user.id, guest.id))
    return 'removed'
  }
  await db
    .update(user)
    .set({
      authSubject: newUser.id,
      email: newUser.email.trim().toLowerCase(),
      displayName: newUser.name.trim() || null,
      updatedAt: new Date(),
    })
    .where(eq(user.id, guest.id))
  return 'moved'
}

/**
 * Remove guests whose day is over: their engine data first, then their rows here. A
 * failure for one guest leaves that guest for next time and never stops the others.
 * Returns how many were removed.
 */
export async function sweepGuests(
  now: Date = new Date(),
  db: Db = getDb(),
  remove: Removal = removeFromEngine,
): Promise<number> {
  const cutoff = new Date(now.getTime() - GUEST_LIFETIME_MS)
  const old = await db
    .select({ id: authUser.id })
    .from(authUser)
    .where(and(eq(authUser.isAnonymous, true), lt(authUser.createdAt, cutoff)))
    .limit(SWEEP_AT_MOST)
  let removed = 0
  for (const { id } of old) {
    try {
      const rows = await db.select().from(user).where(eq(user.authSubject, id))
      for (const row of rows) {
        await remove(row.id)
        await db.delete(user).where(eq(user.id, row.id))
      }
      // Sessions and accounts go with the login row.
      await db.delete(authUser).where(eq(authUser.id, id))
      removed += 1
    } catch {
      // Left for the next sweep.
    }
  }
  return removed
}

const SWEEP_EVERY_MS = 15 * 60 * 1000

/**
 * Clear out old guests every quarter of an hour, so "deleted after one day" holds even
 * when no new guest arrives. Each pass keeps going until nothing is left to remove.
 * Started once per server process; never in tests.
 */
export function startGuestSweeper(): void {
  const flag = globalThis as { __guestSweeper?: boolean }
  if (
    flag.__guestSweeper ||
    process.env.VITEST ||
    process.env.NODE_ENV === 'test'
  ) {
    return
  }
  flag.__guestSweeper = true
  const pass = async () => {
    try {
      for (let round = 0; round < 50; round += 1) {
        if ((await sweepGuests()) === 0) break
      }
    } catch {
      // Tried again at the next turn of the timer.
    }
  }
  void pass()
  setInterval(() => void pass(), SWEEP_EVERY_MS).unref()
}
