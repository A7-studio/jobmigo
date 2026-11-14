import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleAccountDelete, handleAccountExport } from '#/server/account'
import { getDb } from '#/server/db/client'
import { authUser, role, staffMember, user } from '#/server/db/schema'
import { closeDb, resetData } from './helpers'

const db = getDb()
const TOKEN = 'a-very-secret-engine-token-of-sufficient-length'
const env = { ENGINE_URL: 'http://engine.test:8000', ENGINE_TOKEN: TOKEN }
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })
const req = (method: string) =>
  new Request('http://app.test/api/account', { method })

async function person(subject: string, email: string) {
  await db.insert(authUser).values({
    id: subject,
    name: 'P',
    email,
    createdAt: new Date(),
    updatedAt: new Date(),
  })
  const [row] = await db
    .insert(user)
    .values({ authSubject: subject, email })
    .returning()
  return row
}

beforeEach(resetData)
afterAll(closeDb)

describe('deleting an account', () => {
  it('removes the engine work first, then the app user and the login, and only theirs', async () => {
    const me = await person('ba_me', 'me@example.com')
    const other = await person('ba_other', 'other@example.com')
    const fetchFn = vi.fn(
      async (..._a: unknown[]) => new Response(null, { status: 204 }),
    )
    const r = await handleAccountDelete(req('DELETE'), {
      fetchFn,
      env,
      db,
      requireUser: async () => ({ id: me.id }),
    })
    expect(r.status).toBe(204)
    const init = fetchFn.mock.calls[0]?.[1] as {
      method: string
      headers: Record<string, string>
    }
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe(
      'http://engine.test:8000/internal/account',
    )
    expect(init.method).toBe('DELETE')
    expect(init.headers['x-user-id']).toBe(me.id)
    const left = await db.select({ id: user.id }).from(user)
    expect(left.map((x) => x.id)).toEqual([other.id])
    const logins = await db.select({ id: authUser.id }).from(authUser)
    expect(logins.map((x) => x.id)).toEqual(['ba_other'])
  })

  it('removes nothing here when the engine step fails, so it can be tried again', async () => {
    const me = await person('ba_me', 'me@example.com')
    const fetchFn = vi.fn(async (..._a: unknown[]) => reply({ code: 'x' }, 500))
    const r = await handleAccountDelete(req('DELETE'), {
      fetchFn,
      env,
      db,
      requireUser: async () => ({ id: me.id }),
    })
    expect(r.status).toBeGreaterThanOrEqual(500)
    expect(await db.select().from(user).where(eq(user.id, me.id))).toHaveLength(
      1,
    )
    expect(await db.select().from(authUser)).toHaveLength(1)
  })

  it('does not delete a staff account from here', async () => {
    const boss = await person('ba_boss', 'boss@example.com')
    const [owner] = await db.select().from(role).where(eq(role.name, 'owner'))
    await db
      .insert(staffMember)
      .values({ userId: boss.id, roleId: (owner as { id: string }).id })
    const fetchFn = vi.fn()
    const r = await handleAccountDelete(req('DELETE'), {
      fetchFn,
      env,
      db,
      requireUser: async () => ({ id: boss.id }),
    })
    expect(r.status).toBe(403)
    expect(fetchFn).not.toHaveBeenCalled()
    expect(
      await db.select().from(user).where(eq(user.id, boss.id)),
    ).toHaveLength(1)
  })

  it('needs a session', async () => {
    const fetchFn = vi.fn()
    const r = await handleAccountDelete(req('DELETE'), {
      fetchFn,
      env,
      db,
      requireUser: async () => {
        const { UnauthorizedError } = await import('#/server/errors')
        throw new UnauthorizedError()
      },
    })
    expect(r.status).toBe(401)
    expect(fetchFn).not.toHaveBeenCalled()
  })
})

describe('exporting an account', () => {
  it('serves the engine document as a download for that person only', async () => {
    const fetchFn = vi.fn(async (..._a: unknown[]) =>
      reply({ tables: {}, exportedAt: 'x' }),
    )
    const r = await handleAccountExport(req('GET'), {
      fetchFn,
      env,
      requireUser: async () => ({ id: '3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44' }),
    })
    expect(r.status).toBe(200)
    expect(r.headers.get('content-disposition')).toMatch(
      /^attachment; filename="jobmigo-data-\d{4}-\d{2}-\d{2}\.json"$/,
    )
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe(
      'http://engine.test:8000/internal/account/export',
    )
    expect(await r.json()).toEqual({ tables: {}, exportedAt: 'x' })
  })
})
