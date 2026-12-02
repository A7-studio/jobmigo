import { readFileSync } from 'node:fs'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { auth } from '#/lib/auth'
import { getDb } from '#/server/db/client'
import { authAccount, authSession, authUser, user } from '#/server/db/schema'
import {
  CODES_PER_HOUR,
  CODES_PER_HOUR_ALL,
  MOST_ADDRESSES,
  allowCode,
  clientAddressHeaders,
  forgetCodes,
  looksLikeAddress,
} from '#/server/sign-in-codes'
import { closeDb, resetData } from './helpers'

const mail = vi.hoisted(() => ({
  send: vi.fn<(message: { to: string; text: string }) => Promise<void>>(),
  broken: false,
}))
vi.mock('#/server/mail', () => ({
  getEmailProvider: () => {
    if (mail.broken) throw new Error('no sender address')
    return mail
  },
}))

const db = getDb()
const BASE = process.env.BETTER_AUTH_URL as string
let address = 0

/**
 * Each call comes from its own network address unless one is given. The address is the
 * one the reverse proxy writes (`x-forwarded-for`); `spoof` is a header a client made up.
 */
function post(
  path: string,
  body: unknown,
  { cookie, ip, spoof }: { cookie?: string; ip?: string; spoof?: string } = {},
) {
  address += 1
  return auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: new URL(BASE).origin,
        'x-forwarded-for': ip ?? `10.0.${address >> 8}.${address & 255}`,
        ...(spoof ? { 'cf-connecting-ip': spoof } : {}),
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  )
}

const ask = (email: string) =>
  post('/email-otp/send-verification-otp', { email, type: 'sign-in' })
const use = (email: string, otp: string, cookie?: string) =>
  post('/sign-in/email-otp', { email, otp }, { cookie })
const lastCode = () =>
  /\d{6}/.exec(mail.send.mock.calls.at(-1)?.[0].text ?? '')?.[0] as string
const wrong = (code: string) => (code === '000000' ? '111111' : '000000')
const codeOf = async (response: Response) =>
  ((await response.json()) as { code?: string }).code
const cookies = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ')

beforeEach(async () => {
  await resetData()
  forgetCodes()
  mail.broken = false
  mail.send.mockReset()
  mail.send.mockResolvedValue()
})
afterAll(closeDb)

describe('signing in with an emailed code', () => {
  it('makes a confirmed account on the first correct code', async () => {
    expect((await ask('New@Example.com')).status).toBe(200)
    const done = await use('new@example.com', lastCode())
    expect(done.status).toBe(200)
    expect(cookies(done)).toContain('session_token')
    const [row] = await db.select().from(authUser)
    expect(row).toMatchObject({
      email: 'new@example.com',
      emailVerified: true,
    })
    const [session] = await db.select().from(authSession)
    const days = (session.expiresAt.getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(29)
  })

  it('signs a returning person in to the same account, once per code', async () => {
    await ask('a@example.com')
    const code = lastCode()
    expect((await use('a@example.com', code)).status).toBe(200)
    expect((await use('a@example.com', code)).status).toBe(400)
    await ask('a@example.com')
    expect((await use('a@example.com', lastCode())).status).toBe(200)
    expect(await db.select().from(authUser)).toHaveLength(1)
  })

  it('keeps an old password account and removes what was never proven', async () => {
    const at = new Date()
    await db.insert(authUser).values({
      id: 'old',
      name: 'Old',
      email: 'old@example.com',
      emailVerified: false,
      createdAt: at,
      updatedAt: at,
    })
    await db.insert(authAccount).values({
      id: 'old-pw',
      accountId: 'old',
      providerId: 'credential',
      userId: 'old',
      password: 'hash',
      updatedAt: at,
    })
    await ask('old@example.com')
    expect((await use('old@example.com', lastCode())).status).toBe(200)
    const [row] = await db.select().from(authUser)
    expect(row).toMatchObject({ id: 'old', emailVerified: true })
    expect(await db.select().from(authAccount)).toHaveLength(0)
  })

  it('moves a guest’s work to the new login', async () => {
    const guest = await post('/sign-in/anonymous', {})
    const [login] = await db.select().from(authUser)
    const [work] = await db
      .insert(user)
      .values({ authSubject: login.id, email: login.email })
      .returning()
    await ask('kept@example.com')
    const done = await use('kept@example.com', lastCode(), cookies(guest))
    expect(done.status).toBe(200)
    const [moved] = await db.select().from(user).where(eq(user.id, work.id))
    expect(moved.email).toBe('kept@example.com')
    expect(moved.authSubject).not.toBe(login.id)
  })

  it('refuses a wrong code and gives up after three', async () => {
    await ask('b@example.com')
    const code = lastCode()
    for (let i = 0; i < 3; i += 1) {
      expect(await codeOf(await use('b@example.com', wrong(code)))).toBe(
        'INVALID_OTP',
      )
    }
    expect(await codeOf(await use('b@example.com', code))).toBe(
      'TOO_MANY_ATTEMPTS',
    )
    expect(await db.select().from(authUser)).toHaveLength(0)
  })

  it('refuses a code after ten minutes', async () => {
    await ask('c@example.com')
    const code = lastCode()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 11 * 60_000)
    try {
      expect(await codeOf(await use('c@example.com', code))).toBe('OTP_EXPIRED')
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops after a few codes for one address', async () => {
    for (let i = 0; i < CODES_PER_HOUR; i += 1) {
      expect((await ask('d@example.com')).status).toBe(200)
    }
    const refused = await ask('D@example.com')
    expect(refused.status).toBe(429)
    expect(await codeOf(refused)).toBe('TOO_MANY_CODES')
    expect(mail.send).toHaveBeenCalledTimes(CODES_PER_HOUR)
  })

  it('limits how often one network address can ask', async () => {
    const seen: number[] = []
    for (let i = 0; i < 4; i += 1) {
      const response = await post(
        '/email-otp/send-verification-otp',
        { email: `n${i}@example.com`, type: 'sign-in' },
        { ip: '10.9.9.9' },
      )
      seen.push(response.status)
    }
    expect(seen).toEqual([200, 200, 200, 429])
  })

  it('ignores an address header the client made up', async () => {
    const seen: number[] = []
    for (let i = 0; i < 4; i += 1) {
      const response = await post(
        '/email-otp/send-verification-otp',
        { email: `s${i}@example.com`, type: 'sign-in' },
        { ip: '10.8.8.8', spoof: `203.0.113.${i + 1}` },
      )
      seen.push(response.status)
    }
    expect(seen).toEqual([200, 200, 200, 429])
  })

  it("stops all sign-in email after the hour's overall share", () => {
    const at = Date.now()
    for (let i = 0; i < CODES_PER_HOUR_ALL; i += 1) {
      expect(allowCode(`all${i}@example.com`, false, at)).toBe('ok')
    }
    expect(allowCode('another@example.com', false, at)).toBe('busy')
    expect(allowCode('all0@example.com', false, at)).toBe('busy')
    expect(allowCode('later@example.com', false, at + 61 * 60_000)).toBe('ok')
  })

  it('answers busy over the wire once the overall share is used', async () => {
    const at = Date.now()
    for (let i = 0; i < CODES_PER_HOUR_ALL; i += 1) {
      allowCode(`fill${i}@example.com`, false, at)
    }
    const response = await ask('late@example.com')
    expect(response.status).toBe(429)
    expect(await codeOf(response)).toBe('CODES_BUSY')
    expect(mail.send).not.toHaveBeenCalled()
  })

  it('keeps sending to people who have an account while new addresses wait', async () => {
    const at = new Date()
    await db.insert(authUser).values({
      id: 'known',
      name: 'Known',
      email: 'known@example.com',
      emailVerified: true,
      createdAt: at,
      updatedAt: at,
    })
    for (let i = 0; i < CODES_PER_HOUR_ALL; i += 1) {
      allowCode(`fill${i}@example.com`, false)
    }
    expect((await ask('Known@Example.com')).status).toBe(200)
    const stranger = await ask('stranger@example.com')
    expect(await codeOf(stranger)).toBe('CODES_BUSY')
    // Their own share still applies.
    for (let i = 0; i < CODES_PER_HOUR - 1; i += 1)
      await ask('known@example.com')
    expect(await codeOf(await ask('known@example.com'))).toBe('TOO_MANY_CODES')
  })

  it('does not count an existing account against the new-address share', () => {
    for (let i = 0; i < 100; i += 1) {
      expect(allowCode(`known${i}@example.com`, true)).toBe('ok')
    }
    expect(allowCode('new@example.com', false)).toBe('ok')
  })

  it('holds a bounded number of addresses', () => {
    const at = Date.now()
    for (let i = 0; i < MOST_ADDRESSES; i += 1) {
      allowCode(`held${i}@example.com`, true, at)
    }
    expect(allowCode('one-more@example.com', true, at)).toBe('busy')
    expect(allowCode('held0@example.com', true, at)).toBe('ok')
    expect(allowCode('one-more@example.com', true, at + 61 * 60_000)).toBe('ok')
  })

  it('says so when the mail setup itself is broken', async () => {
    mail.broken = true
    const response = await ask('g@example.com')
    expect(response.status).toBe(503)
    expect(await codeOf(response)).toBe('CODE_NOT_SENT')
  })

  it('uses only the address and the code to sign in', async () => {
    await ask('h@example.com')
    const code = lastCode()
    const body = (extra: Record<string, unknown>, email = 'h@example.com') =>
      post('/sign-in/email-otp', { email, otp: code, ...extra })
    expect((await body({ name: 'Someone' })).status).toBe(400)
    expect((await body({ image: 'https://example.com/a.png' })).status).toBe(
      400,
    )
    expect((await body({}, 'x'.repeat(300_000))).status).toBe(400)
    expect(await db.select().from(authUser)).toHaveLength(0)
    expect((await body({})).status).toBe(200)
  })

  it('refuses oversized or malformed addresses without keeping them', async () => {
    const huge = `${'a'.repeat(300_000)}@example.com`
    for (const email of [huge, 'no-at-sign', 'a@b', ' @x.com', 12, null]) {
      const response = await post('/email-otp/send-verification-otp', {
        email,
        type: 'sign-in',
      })
      expect(response.status).toBe(400)
    }
    expect(mail.send).not.toHaveBeenCalled()
    expect(looksLikeAddress(huge)).toBe(false)
    expect(looksLikeAddress(`${'a'.repeat(242)}@example.com`)).toBe(true)
    // Nothing was counted: a full set of codes is still allowed afterwards.
    for (let i = 0; i < CODES_PER_HOUR; i += 1) {
      expect(allowCode('x@example.com', false)).toBe('ok')
    }
  })

  it('trusts the Cloudflare header only when told to', () => {
    expect(clientAddressHeaders(false)).toEqual(['x-forwarded-for'])
    expect(clientAddressHeaders(true)).toEqual(['cf-connecting-ip'])
  })

  it('says so when the code could not be sent', async () => {
    mail.send.mockRejectedValueOnce(new Error('down'))
    const response = await ask('e@example.com')
    expect(response.status).toBe(503)
    expect(await codeOf(response)).toBe('CODE_NOT_SENT')
    expect((await ask('e@example.com')).status).toBe(200)
  })

  it('sends no other kind of code', async () => {
    const response = await post('/email-otp/send-verification-otp', {
      email: 'f@example.com',
      type: 'forget-password',
    })
    expect(response.status).toBe(400)
    expect(mail.send).not.toHaveBeenCalled()
  })

  it('has no password or unused routes', async () => {
    for (const path of [
      '/sign-up/email',
      '/sign-in/email',
      '/request-password-reset',
      '/reset-password',
      '/change-password',
      '/email-otp/reset-password',
      '/email-otp/change-email',
      '/email-otp/verify-email',
    ]) {
      expect((await post(path, {})).status, path).toBe(404)
    }
  })
})

describe('migration 0010, remove passwords', () => {
  it('deletes password rows and unconfirmed sessions, and nothing else', async () => {
    const at = new Date()
    const later = new Date(at.getTime() + 86_400_000)
    const person = (id: string, verified: boolean, guest = false) =>
      db.insert(authUser).values({
        id,
        name: id,
        email: `${id}@example.com`,
        emailVerified: verified,
        isAnonymous: guest,
        createdAt: at,
        updatedAt: at,
      })
    const login = (id: string, provider: string) =>
      db.insert(authAccount).values({
        id: `${id}-${provider}`,
        accountId: id,
        providerId: provider,
        userId: id,
        password: provider === 'credential' ? 'hash' : null,
        updatedAt: at,
      })
    const session = (id: string) =>
      db.insert(authSession).values({
        id: `s-${id}`,
        token: `t-${id}`,
        userId: id,
        expiresAt: later,
        updatedAt: at,
      })
    for (const [id, verified, guest] of [
      ['unconfirmed', false, false],
      ['confirmed', true, false],
      ['guest', false, true],
    ] as const) {
      await person(id, verified, guest)
      await session(id)
    }
    await login('unconfirmed', 'credential')
    await login('confirmed', 'credential')
    await login('confirmed', 'google')

    const file = readFileSync(
      new URL('../drizzle/0010_remove_passwords.sql', import.meta.url),
      'utf8',
    )
    for (const statement of file.split('--> statement-breakpoint')) {
      await db.execute(sql.raw(statement))
    }

    const accounts = await db.select().from(authAccount)
    expect(accounts.map((a) => a.id)).toEqual(['confirmed-google'])
    const sessions = await db.select().from(authSession)
    expect(sessions.map((s) => s.userId).sort()).toEqual(['confirmed', 'guest'])
    expect(await db.select().from(authUser)).toHaveLength(3)
  })
})
