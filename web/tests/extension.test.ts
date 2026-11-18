import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { getDb } from '#/server/db/client'
import { extensionPairing, extensionToken, user } from '#/server/db/schema'
import {
  MAX_TOKENS,
  PAIRING_MS,
  authenticate,
  createPairing,
  exchangePairing,
  listTokens,
  normaliseCode,
  revokeToken,
} from '#/server/extension/tokens'
import {
  handleExchange,
  handleFill,
  handlePairing,
  contactLine,
  handleProfile,
  handleAnswer,
  handleApplied,
  handleResume,
  handleRevoke,
  handleTokens,
} from '#/server/extension/http'
import { createRateLimiter } from '#/server/rate-limit'
import { closeDb, resetData } from './helpers'

vi.mock('#/lib/auth', () => ({
  auth: { api: { getSession: async () => null } },
}))

const db = getDb()
const env = {
  ENGINE_URL: 'http://engine.test:8000',
  ENGINE_TOKEN: 'a-very-secret-engine-token-of-sufficient-length',
}
let ada = { id: '', email: '' }
let bob = { id: '', email: '' }

async function person(sub: string, email: string) {
  const [row] = await db
    .insert(user)
    .values({ authSubject: sub, email })
    .returning()
  return { id: row.id, email: row.email }
}

const bearer = (token: string) =>
  new Request('http://app.test/x', {
    headers: { authorization: `Bearer ${token}` },
  })

async function connect(userId: string, label = 'Chrome on Mac') {
  const { code } = await createPairing(userId)
  return (await exchangePairing(code, label)).token
}

beforeEach(async () => {
  await resetData()
  ada = await person('a', 'ada@example.com')
  bob = await person('b', 'bob@example.com')
})
afterAll(closeDb)

describe('pairing codes', () => {
  it('are 8 easy-to-read characters and work once', async () => {
    const { code } = await createPairing(ada.id)
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{8}$/)
    const { token } = await exchangePairing(code.toLowerCase(), 'Chrome')
    expect(token.startsWith('jmx_')).toBe(true)
    await expect(exchangePairing(code, 'Chrome')).rejects.toMatchObject({
      status: 422,
    })
  })

  it('ignore spaces and dashes when typed', () => {
    expect(normaliseCode('abcd-2345 ')).toBe('ABCD2345')
  })

  it('expire, and wrong and expired codes look the same', async () => {
    const start = new Date('2026-11-18T10:00:00Z')
    const { code } = await createPairing(ada.id, db, () => start)
    const late = () => new Date(start.getTime() + PAIRING_MS + 1)
    const expired = await exchangePairing(code, 'x', db, late).catch(
      (e: unknown) => e,
    )
    const wrong = await exchangePairing('ZZZZZZZZ', 'x').catch(
      (e: unknown) => e,
    )
    expect(expired).toMatchObject({ status: 422 })
    expect((expired as Error).message).toBe((wrong as Error).message)
  })

  it('are kept only as hashes, and a new code retires the unused old one', async () => {
    const first = await createPairing(ada.id)
    const second = await createPairing(ada.id)
    const rows = await db.select().from(extensionPairing)
    expect(rows).toHaveLength(1)
    expect(rows[0].codeHash).not.toContain(second.code)
    await expect(exchangePairing(first.code, 'x')).rejects.toMatchObject({
      status: 422,
    })
  })

  it('cannot be claimed twice at once', async () => {
    const { code } = await createPairing(ada.id)
    const results = await Promise.allSettled([
      exchangePairing(code, 'a'),
      exchangePairing(code, 'b'),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  })
})

describe('tokens', () => {
  it('identify the person, are stored hashed, and can be revoked', async () => {
    const token = await connect(ada.id)
    const rows = await db.select().from(extensionToken)
    expect(rows[0].tokenHash).not.toContain(token)
    expect(await authenticate(bearer(token).headers)).toMatchObject({
      id: ada.id,
    })
    const [{ id }] = await listTokens(ada.id)
    await revokeToken(ada.id, id)
    await expect(authenticate(bearer(token).headers)).rejects.toMatchObject({
      status: 401,
    })
  })

  it('are refused when missing, malformed or unknown', async () => {
    for (const header of ['', 'Bearer', 'Bearer nope', 'Bearer jmx_unknown']) {
      await expect(
        authenticate(new Headers(header ? { authorization: header } : {})),
      ).rejects.toMatchObject({ status: 401 })
    }
  })

  it('cannot be revoked by someone else', async () => {
    await connect(ada.id)
    const [{ id }] = await listTokens(ada.id)
    await expect(revokeToken(bob.id, id)).rejects.toMatchObject({ status: 404 })
    expect(await listTokens(ada.id)).toHaveLength(1)
  })

  it('keep only the newest few connections', async () => {
    const tokens: string[] = []
    for (let i = 0; i < MAX_TOKENS + 1; i++) {
      tokens.push(await connect(ada.id, `Browser ${i}`))
    }
    expect(await listTokens(ada.id)).toHaveLength(MAX_TOKENS)
    await expect(authenticate(bearer(tokens[0]).headers)).rejects.toMatchObject(
      { status: 401 },
    )
    expect(
      await authenticate(bearer(tokens[MAX_TOKENS]).headers),
    ).toMatchObject({ id: ada.id })
  })

  it('stop working when the account is not active', async () => {
    const token = await connect(ada.id)
    await db
      .update(user)
      .set({ status: 'suspended' })
      .where(eq(user.id, ada.id))
    await expect(authenticate(bearer(token).headers)).rejects.toMatchObject({
      status: 401,
    })
  })

  it('are removed with the account', async () => {
    await connect(ada.id)
    await db.delete(user).where(eq(user.id, ada.id))
    expect(await db.select().from(extensionToken)).toHaveLength(0)
  })
})

describe('the website side', () => {
  const as =
    (who: { id: string }, guest = false) =>
    async () => ({
      ...who,
      guest,
    })

  it('gives a signed-in person a code, but not a guest', async () => {
    const ok = await handlePairing(new Request('http://app.test/x'), {
      requireUser: as(ada),
    })
    expect(ok.status).toBe(201)
    const body = (await ok.json()) as { code: string }
    expect(body.code).toHaveLength(8)
    const guest = await handlePairing(new Request('http://app.test/x'), {
      requireUser: as(ada, true),
    })
    expect(guest.status).toBe(403)
  })

  it('limits how many codes one person can make', async () => {
    const pairingLimiter = createRateLimiter({ max: 1, windowMs: 60_000 })
    const deps = { requireUser: as(ada), pairingLimiter }
    const req = () => new Request('http://app.test/x')
    expect((await handlePairing(req(), deps)).status).toBe(201)
    expect((await handlePairing(req(), deps)).status).toBe(429)
  })

  it('lists and disconnects only their own browsers', async () => {
    await connect(ada.id)
    const mine = await handleTokens(new Request('http://app.test/x'), {
      requireUser: as(ada),
    })
    const { browsers } = (await mine.json()) as {
      browsers: { id: string }[]
    }
    expect(browsers).toHaveLength(1)
    const theirs = await handleTokens(new Request('http://app.test/x'), {
      requireUser: as(bob),
    })
    expect(((await theirs.json()) as { browsers: unknown[] }).browsers).toEqual(
      [],
    )
    const stranger = await handleRevoke(
      new Request('http://app.test/x', { method: 'DELETE' }),
      browsers[0].id,
      { requireUser: as(bob) },
    )
    expect(stranger.status).toBe(404)
    const bad = await handleRevoke(
      new Request('http://app.test/x', { method: 'DELETE' }),
      'not-an-id',
      { requireUser: as(ada) },
    )
    expect(bad.status).toBe(404)
    const done = await handleRevoke(
      new Request('http://app.test/x', { method: 'DELETE' }),
      browsers[0].id,
      { requireUser: as(ada) },
    )
    expect(done.status).toBe(204)
  })

  it('exchanges a code over HTTP and rate limits guessing', async () => {
    const { code } = await createPairing(ada.id)
    const post = (body: unknown) =>
      new Request('http://app.test/x', {
        method: 'POST',
        body: JSON.stringify(body),
      })
    const exchangeLimiter = createRateLimiter({ max: 3, windowMs: 60_000 })
    const deps = { exchangeLimiter }
    const good = await handleExchange(post({ code, label: 'Chrome' }), deps)
    expect(good.status).toBe(201)
    expect(((await good.json()) as { token: string }).token).toMatch(/^jmx_/)
    expect((await handleExchange(post({ code }), deps)).status).toBe(422)
    expect((await handleExchange(post({ code: 5 }), deps)).status).toBe(422)
    expect((await handleExchange(post({ code }), deps)).status).toBe(429)
  })
})

describe('the extension side', () => {
  const authAs = (who: { id: string; email: string }) => async () => ({
    ...who,
    name: 'Ada Lovelace',
    tokenId: 't',
  })
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status })

  it('sends only facts the person confirmed or edited', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.endsWith('/internal/profile'))
        return reply({
          headline: 'Engineer',
          summary: null,
          experiences: [
            { id: '1', company: 'A', status: 'confirmed' },
            { id: '2', company: 'B', status: 'extracted' },
          ],
          skills: [
            { id: '3', name: 'Dart', status: 'edited' },
            { id: '4', name: 'Rust', status: 'extracted' },
          ],
          achievements: [],
          projects: [],
          education: [],
        })
      if (url.endsWith('/details')) return reply({ city: 'Nairobi' })
      return reply({ plan: 'free', used: 1, limit: 3, left: 2 })
    })
    const response = await handleProfile(new Request('http://app.test/x'), {
      authenticate: authAs(ada),
      fetchFn,
      env,
    })
    const body = (await response.json()) as {
      profile: { experiences: { id: string }[]; skills: { id: string }[] }
      details: { city: string }
      account: { name: string; email: string }
      usage: { left: number }
    }
    expect(body.profile.experiences.map((e) => e.id)).toEqual(['1'])
    expect(body.profile.skills.map((e) => e.id)).toEqual(['3'])
    expect(body.details.city).toBe('Nairobi')
    expect(body.account).toEqual({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
    })
    expect(body.usage.left).toBe(2)
  })

  it('answers a person with no profile yet', async () => {
    const fetchFn = vi.fn(async (url: string) =>
      url.endsWith('/internal/profile')
        ? reply({ code: 'not_found', message: 'Not found.' }, 404)
        : reply({ plan: 'free', used: 0, limit: 3, left: 3 }),
    )
    const response = await handleProfile(new Request('http://app.test/x'), {
      authenticate: authAs(ada),
      fetchFn,
      env,
    })
    expect(response.status).toBe(200)
    expect(((await response.json()) as { profile: unknown }).profile).toBeNull()
  })

  it('refuses a request without a valid token and never calls the engine', async () => {
    const fetchFn = vi.fn()
    const response = await handleProfile(new Request('http://app.test/x'), {
      fetchFn,
      env,
    })
    expect(response.status).toBe(401)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('counts a fill for the token owner only, and checks the host', async () => {
    const fetchFn = vi.fn(async (_url: string, init: RequestInit) => {
      expect(JSON.parse(init.body as string)).toEqual({
        host: 'boards.greenhouse.io',
      })
      return reply({ plan: 'free', used: 1, limit: 3, left: 2 })
    })
    const post = (body: unknown) =>
      new Request('http://app.test/x', {
        method: 'POST',
        body: JSON.stringify(body),
      })
    const deps = { authenticate: authAs(ada), fetchFn, env }
    expect(
      (await handleFill(post({ host: 'boards.greenhouse.io' }), deps)).status,
    ).toBe(201)
    for (const bad of [{}, { host: 'A B' }, { host: 'x' }, { host: 5 }]) {
      expect((await handleFill(post(bad), deps)).status).toBe(422)
    }
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const headers = fetchFn.mock.calls[0][1].headers as Record<string, string>
    expect(headers['x-user-id']).toBe(ada.id)
  })

  it('passes the engine refusal at the limit through as 429', async () => {
    const fetchFn = vi.fn(async () =>
      reply({ code: 'quota_reached', message: 'Used up.' }, 429),
    )
    const response = await handleFill(
      new Request('http://app.test/x', {
        method: 'POST',
        body: JSON.stringify({ host: 'boards.greenhouse.io' }),
      }),
      { authenticate: authAs(ada), fetchFn, env },
    )
    expect(response.status).toBe(429)
  })
})

describe('the resume', () => {
  const authAs = (who: { id: string; email: string }) => async () => ({
    ...who,
    name: 'Ada Lovelace',
    tokenId: 't',
  })
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status })
  const post = (body: unknown) =>
    new Request('http://app.test/x', {
      method: 'POST',
      body: JSON.stringify(body),
    })

  it('builds the contact line from what the person saved', () => {
    expect(
      contactLine('a@b.co', {
        phone: '+254 7',
        city: 'Nairobi',
        country: 'Kenya',
      }),
    ).toBe('a@b.co | +254 7 | Nairobi, Kenya')
    expect(contactLine('a@b.co', {})).toBe('a@b.co')
  })

  it('asks the engine for the CV with the account name and contact', async () => {
    const fetchFn = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/details'))
        return reply({ phone: '+254 7', city: 'Nairobi' })
      expect(JSON.parse(init.body as string)).toEqual({
        url: 'https://job-boards.eu.greenhouse.io/acme/jobs/1',
        name: 'Ada Lovelace',
        contact: 'ada@example.com | +254 7 | Nairobi',
      })
      return reply({ matched: true, hasCv: true, file: { data: 'JVBERg==' } })
    })
    const response = await handleResume(
      post({ url: 'https://job-boards.eu.greenhouse.io/acme/jobs/1' }),
      { authenticate: authAs(ada), fetchFn, env },
    )
    expect(response.status).toBe(200)
    expect(((await response.json()) as { matched: boolean }).matched).toBe(true)
  })

  it('passes a free plan through as the engine refusal', async () => {
    const fetchFn = vi.fn(async (url: string) =>
      url.endsWith('/details')
        ? reply({})
        : reply({ code: 'plan_required', message: 'Needs a pass.' }, 402),
    )
    const response = await handleResume(post({ url: 'https://x.test/a' }), {
      authenticate: authAs(ada),
      fetchFn,
      env,
    })
    expect(response.status).toBe(402)
  })

  it('refuses a missing token or a bad body before calling the engine', async () => {
    const fetchFn = vi.fn()
    expect(
      (await handleResume(post({ url: 'https://x.test' }), { fetchFn, env }))
        .status,
    ).toBe(401)
    for (const bad of [{}, { url: 5 }, { url: 'x'.repeat(2001) }]) {
      const response = await handleResume(post(bad), {
        authenticate: authAs(ada),
        fetchFn,
        env,
      })
      expect(response.status).toBe(422)
    }
    expect(fetchFn).not.toHaveBeenCalled()
  })
})

describe('mark as applied', () => {
  const authAs = async () => ({ ...ada, name: 'Ada', tokenId: 't' })
  const post = (body: unknown) =>
    new Request('http://app.test/x', {
      method: 'POST',
      body: JSON.stringify(body),
    })

  it('sends only the page address to the engine', async () => {
    const fetchFn = vi.fn(async (_url: string, init: RequestInit) => {
      expect(JSON.parse(init.body as string)).toEqual({
        url: 'https://boards.greenhouse.io/acme/jobs/1',
      })
      return new Response(JSON.stringify({ matched: true, already: false }), {
        status: 200,
      })
    })
    const response = await handleApplied(
      post({ url: 'https://boards.greenhouse.io/acme/jobs/1', stage: 'offer' }),
      { authenticate: authAs, fetchFn, env },
    )
    expect(response.status).toBe(200)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('refuses a missing token or a bad body before calling the engine', async () => {
    const fetchFn = vi.fn()
    expect(
      (await handleApplied(post({ url: 'https://x.test' }), { fetchFn, env }))
        .status,
    ).toBe(401)
    for (const bad of [{}, { url: 5 }, { url: 'x'.repeat(2001) }]) {
      const response = await handleApplied(post(bad), {
        authenticate: authAs,
        fetchFn,
        env,
      })
      expect(response.status).toBe(422)
    }
    expect(fetchFn).not.toHaveBeenCalled()
  })
})

describe('drafted answers', () => {
  const authAs = async () => ({ ...ada, name: 'Ada', tokenId: 't' })
  const post = (body: unknown) =>
    new Request('http://app.test/x', {
      method: 'POST',
      body: JSON.stringify(body),
    })
  const URL = 'https://boards.greenhouse.io/acme/jobs/1'

  it('sends only the address and the trimmed question to the engine', async () => {
    const fetchFn = vi.fn(async (_url: string, init: RequestInit) => {
      expect(JSON.parse(init.body as string)).toEqual({
        url: URL,
        question: 'Why us?',
      })
      return new Response(JSON.stringify({ matched: true, text: 'x' }), {
        status: 200,
      })
    })
    const response = await handleAnswer(
      post({ url: URL, question: '  Why us?  ', docType: 'cv' }),
      { authenticate: authAs, fetchFn, env },
    )
    expect(response.status).toBe(200)
  })

  it('passes a plan limit through as the engine refusal', async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ code: 'quota_reached', message: 'Used up.' }),
          { status: 429 },
        ),
    )
    const response = await handleAnswer(
      post({ url: URL, question: 'Why us?' }),
      { authenticate: authAs, fetchFn, env },
    )
    expect(response.status).toBe(429)
  })

  it('refuses a missing token or a bad body before calling the engine', async () => {
    const fetchFn = vi.fn()
    expect(
      (
        await handleAnswer(post({ url: URL, question: 'Why us?' }), {
          fetchFn,
          env,
        })
      ).status,
    ).toBe(401)
    for (const bad of [
      {},
      { url: URL },
      { url: URL, question: 'hi' },
      { url: URL, question: 'x'.repeat(501) },
      { url: 5, question: 'Why us?' },
    ]) {
      const response = await handleAnswer(post(bad), {
        authenticate: authAs,
        fetchFn,
        env,
      })
      expect(response.status).toBe(422)
    }
    expect(fetchFn).not.toHaveBeenCalled()
  })
})
