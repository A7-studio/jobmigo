import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { getDb } from '#/server/db/client'
import { authUser, emailLog, user } from '#/server/db/schema'
import {
  DIGEST_HOUR,
  plan,
  readUnsubscribeToken,
  runLifecycle,
  unsubscribe,
  unsubscribeToken,
} from '#/server/lifecycle'
import type { Person, Summary } from '#/server/lifecycle'
import type { EmailMessage } from '#/server/mail'
import { closeDb, resetData } from './helpers'

process.env.BETTER_AUTH_SECRET ??= 'test-secret-of-sufficient-length-1234567890'

const NOW = new Date('2026-11-19T06:30:00Z') // 09:30 in Nairobi
const HOUR = 3_600_000
const DAY = 24 * HOUR

const person = (over: Partial<Person> = {}): Person => ({
  id: '00000000-0000-4000-8000-000000000001',
  email: 'ada@example.com',
  name: 'Ada Lovelace',
  timezone: 'Africa/Nairobi',
  createdAt: new Date(NOW.getTime() - 30 * DAY),
  verified: true,
  emailDigest: true,
  emailNews: true,
  ...over,
})
const summary = (over: Partial<Summary> = {}): Summary => ({
  plan: null,
  until: null,
  newMatches: 0,
  top: [],
  ...over,
})
const kinds = (p: Person, s: Summary | null, now = NOW) =>
  plan(p, s, now).map((x) => x.kind)

describe('which emails are due', () => {
  it('welcomes only a new account', () => {
    expect(
      kinds(person({ createdAt: new Date(NOW.getTime() - HOUR) }), null),
    ).toEqual(['welcome'])
    expect(kinds(person(), null)).toEqual([])
  })

  it('sends the digest after the morning hour, once a local day, only with new jobs', () => {
    const s = summary({ newMatches: 3 })
    expect(plan(person(), s, NOW)).toEqual([
      { kind: 'digest', key: '2026-11-19' },
    ])
    const early = new Date('2026-11-19T04:00:00Z') // 07:00 in Nairobi
    expect(DIGEST_HOUR).toBe(8)
    expect(kinds(person(), s, early)).toEqual([])
    expect(kinds(person(), summary())).toEqual([])
    expect(kinds(person({ emailDigest: false }), s)).toEqual([])
    expect(kinds(person({ verified: false }), s)).toEqual([])
  })

  it('reminds two days before a pass ends, keyed by the end', () => {
    const until = new Date(NOW.getTime() + DAY).toISOString()
    expect(plan(person(), summary({ plan: 'week', until }), NOW)).toEqual([
      { kind: 'pass_ending', key: until },
    ])
    const far = new Date(NOW.getTime() + 5 * DAY).toISOString()
    expect(kinds(person(), summary({ plan: 'week', until: far }))).toEqual([])
  })

  it('wins back one to two weeks after a pass ended, unless news is off', () => {
    const until = new Date(NOW.getTime() - 8 * DAY).toISOString()
    const s = summary({ plan: 'pro', until })
    expect(kinds(person(), s)).toEqual(['win_back'])
    expect(kinds(person({ emailNews: false }), s)).toEqual([])
    const long = new Date(NOW.getTime() - 20 * DAY).toISOString()
    expect(kinds(person(), summary({ plan: 'pro', until: long }))).toEqual([])
  })
})

describe('unsubscribe links', () => {
  it('round-trips and rejects a changed token', () => {
    const t = unsubscribeToken('u-1', 'digest')
    expect(readUnsubscribeToken(t)).toEqual({ userId: 'u-1', what: 'digest' })
    expect(readUnsubscribeToken(t.replace('digest', 'news'))).toBeNull()
    expect(readUnsubscribeToken('nonsense')).toBeNull()
  })
})

describe('sending', () => {
  const db = getDb()
  beforeEach(async () => {
    await db.delete(emailLog)
    await resetData()
  })
  afterAll(async () => {
    await resetData()
    await closeDb()
  })

  async function seed(subject: string, email: string, anonymous = false) {
    await db.insert(authUser).values({
      id: subject,
      name: 'Ada',
      email,
      emailVerified: true,
      isAnonymous: anonymous,
      createdAt: NOW,
      updatedAt: NOW,
    })
    const [row] = await db
      .insert(user)
      .values({
        authSubject: subject,
        email,
        createdAt: new Date(NOW.getTime() - HOUR),
      })
      .returning()
    return row
  }

  it('sends each email once, skips guests, and retries a failed send', async () => {
    const ada = await seed('sub-ada', 'ada@example.com')
    await seed('sub-guest', 'guest@example.com', true)
    const sent: EmailMessage[] = []
    let fail = true
    const deps = {
      db,
      now: NOW,
      summarize: () =>
        Promise.resolve(
          summary({
            newMatches: 2,
            top: [{ title: 'Dev', company: 'Acme', score: 90 }],
          }),
        ),
      send: (m: EmailMessage) => {
        if (fail) return Promise.resolve(false)
        sent.push(m)
        return Promise.resolve(true)
      },
    }
    expect(await runLifecycle(deps)).toBe(0)
    fail = false
    expect(await runLifecycle(deps)).toBe(2)
    expect(await runLifecycle(deps)).toBe(0)
    expect(sent.map((m) => m.to)).toEqual([
      'ada@example.com',
      'ada@example.com',
    ])
    const digest = sent.find((m) => m.subject.includes('new jobs'))
    expect(digest?.headers?.['List-Unsubscribe']).toContain(
      '/email/unsubscribe?token=',
    )
    expect(digest?.text).toContain('Dev at Acme')

    expect(await unsubscribe(unsubscribeToken(ada.id, 'digest'), db)).toBe(
      'done',
    )
    const [row] = await db.select().from(user).where(eq(user.id, ada.id))
    expect(row.emailDigest).toBe(false)
    expect(row.emailNews).toBe(true)
  })
})
