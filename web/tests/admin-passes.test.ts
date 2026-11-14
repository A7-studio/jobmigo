import { describe, expect, it, vi } from 'vitest'
import { PermissionDeniedError } from '#/server/errors'
import { handlePassGrant, handlePassLookup } from '#/server/admin/passes'

vi.mock('#/lib/auth', () => ({
  auth: { api: { getSession: async () => null } },
}))

const TOKEN = 'a-very-secret-engine-token-of-sufficient-length'
const env = { ENGINE_URL: 'http://engine.test:8000', ENGINE_TOKEN: TOKEN }
const PERSON = {
  id: '3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44',
  email: 'a@b.co',
  displayName: 'Ada',
}
const staff = async () => ({ id: '9f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a99' })
const reply = (body: unknown) => new Response(JSON.stringify(body))
const post = (body: unknown) =>
  new Request('http://app.test/api/admin/passes', {
    method: 'POST',
    body: JSON.stringify(body),
  })

describe('giving someone a pass', () => {
  it('refuses anyone who is not allowed, and never calls the engine', async () => {
    const fetchFn = vi.fn()
    const response = await handlePassGrant(
      post({ email: 'a@b.co', plan: 'pro', days: 30, reason: 'x' }),
      {
        fetchFn,
        env,
        requireStaff: async () => {
          throw new PermissionDeniedError()
        },
      },
    )
    expect(response.status).toBe(403)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it.each([
    { email: 'a@b.co', plan: 'gold', days: 30, reason: 'x' },
    { email: 'a@b.co', plan: 'pro', days: 0, reason: 'x' },
    { email: 'a@b.co', plan: 'pro', days: 9999, reason: 'x' },
    { email: 'a@b.co', plan: 'pro', days: 30, reason: '  ' },
    { email: 'nope', plan: 'pro', days: 30, reason: 'x' },
  ])('refuses a bad request %#', async (body) => {
    const fetchFn = vi.fn()
    const response = await handlePassGrant(post(body), {
      fetchFn,
      env,
      requireStaff: staff,
      findUser: async () => PERSON,
    })
    expect(response.status).toBe(422)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('says not found for an email nobody has signed in with', async () => {
    const response = await handlePassGrant(
      post({ email: 'x@y.co', plan: 'pro', days: 30, reason: 'x' }),
      { env, requireStaff: staff, findUser: async () => null },
    )
    expect(response.status).toBe(404)
  })

  it('gives the pass, and logs who, why, before and after', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(reply({ plan: 'free', until: null }))
      .mockResolvedValueOnce(
        reply({ plan: 'pro', until: '2026-12-15T00:00:00Z' }),
      )
    const record = vi.fn(async () => undefined)
    const response = await handlePassGrant(
      post({ email: ' A@B.co ', plan: 'pro', days: 30, reason: 'Pilot user' }),
      {
        fetchFn,
        env,
        requireStaff: staff,
        findUser: async () => PERSON,
        record,
      },
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      email: 'a@b.co',
      plan: 'pro',
    })
    const put = fetchFn.mock.calls[1]
    expect(String(put[0])).toContain(`/internal/admin/pass/${PERSON.id}`)
    expect(JSON.parse(String(put[1].body))).toEqual({ plan: 'pro', days: 30 })
    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'pass.grant',
        targetId: PERSON.id,
        reason: 'Pilot user',
        before: { plan: 'free', until: null },
      }),
    )
  })
})

describe('looking someone up', () => {
  it('finds them and shows their pass', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(reply({ plan: 'week', until: '2026-11-22T00:00:00Z' }))
    const response = await handlePassLookup(
      new Request('http://app.test/api/admin/passes?email=a%40b.co'),
      { fetchFn, env, requireStaff: staff, findUser: async () => PERSON },
    )
    expect(await response.json()).toMatchObject({ name: 'Ada', plan: 'week' })
  })
})
