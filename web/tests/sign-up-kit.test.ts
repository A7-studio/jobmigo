import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EMPTY_KIT,
  KIT_FIELDS,
  MAX_EXTRAS,
  filledFields,
  kitFrom,
  kitText,
} from '#/lib/sign-up-kit'
import type { Kit } from '#/lib/sign-up-kit'
import { handleAccountExport } from '#/server/account'
import {
  handleSignUpKitGet,
  handleSignUpKitSave,
} from '#/server/admin/sign-up-kit'
import { getDb } from '#/server/db/client'
import { authUser, signUpKit, user } from '#/server/db/schema'
import { PermissionDeniedError } from '#/server/errors'
import { closeDb, resetData } from './helpers'

vi.mock('#/lib/auth', () => ({
  auth: { api: { getSession: async () => null } },
}))

const db = getDb()
const URL_ = 'http://app.test/api/admin/sign-up-kit'
const as = (id: string) => ({ db, requireStaff: async () => ({ id }) })
const put = (body: unknown) =>
  new Request(URL_, { method: 'PUT', body: JSON.stringify(body) })

async function person(subject: string) {
  const email = `${subject}@example.com`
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
  return (row as { id: string }).id
}

type Stored = { kit: Kit; updatedAt: string | null }
const read = async (id: string) =>
  (await (await handleSignUpKitGet(new Request(URL_), as(id))).json()) as Stored

beforeEach(resetData)
afterAll(closeDb)

describe('the sign-up kit', () => {
  it('starts empty and keeps what is saved, trimmed', async () => {
    const me = await person('me')
    expect(await read(me)).toEqual({ kit: EMPTY_KIT, updatedAt: null })

    const r = await handleSignUpKitSave(
      put({
        headline: '  Full-stack engineer  ',
        hourlyRate: 'USD 40 an hour',
        extras: [
          { question: 'Why AI training?', answer: 'I like it.' },
          { question: ' ', answer: '' },
        ],
        unknownField: 'ignored',
      }),
      as(me),
    )
    expect(r.status).toBe(200)
    const saved = await read(me)
    expect(saved.updatedAt).not.toBeNull()
    expect(saved.kit).toEqual({
      ...EMPTY_KIT,
      headline: 'Full-stack engineer',
      hourlyRate: 'USD 40 an hour',
      extras: [{ question: 'Why AI training?', answer: 'I like it.' }],
    })

    // Saving again replaces the kit; there is still one row.
    await handleSignUpKitSave(put({ headline: 'Engineer' }), as(me))
    expect((await read(me)).kit.headline).toBe('Engineer')
    expect((await read(me)).kit.extras).toEqual([])
    expect(await db.select().from(signUpKit)).toHaveLength(1)
  })

  it('keeps each person to their own kit', async () => {
    const me = await person('me')
    const other = await person('other')
    await handleSignUpKitSave(put({ headline: 'Mine' }), as(me))
    expect((await read(other)).kit.headline).toBe('')
  })

  it('refuses answers that are too long or too many', async () => {
    const me = await person('me')
    const headline = KIT_FIELDS.find((f) => f.key === 'headline')
    const long = await handleSignUpKitSave(
      put({ headline: 'x'.repeat((headline?.max ?? 0) + 1) }),
      as(me),
    )
    expect(long.status).toBe(422)
    const many = await handleSignUpKitSave(
      put({
        extras: Array.from({ length: MAX_EXTRAS + 1 }, () => ({
          question: 'Q',
          answer: 'A',
        })),
      }),
      as(me),
    )
    expect(many.status).toBe(422)
    expect(await db.select().from(signUpKit)).toHaveLength(0)
  })

  it('refuses anyone who is not staff', async () => {
    const requireStaff = async () => {
      throw new PermissionDeniedError()
    }
    for (const response of [
      await handleSignUpKitGet(new Request(URL_), { db, requireStaff }),
      await handleSignUpKitSave(put({ headline: 'x' }), { db, requireStaff }),
    ]) {
      expect(response.status).toBe(403)
    }
    expect(await db.select().from(signUpKit)).toHaveLength(0)
  })

  it('is in the data export, and goes when the person does', async () => {
    const me = await person('me')
    await handleSignUpKitSave(put({ headline: 'Engineer' }), as(me))
    const r = await handleAccountExport(
      new Request('http://app.test/api/account/export'),
      {
        db,
        requireUser: async () => ({ id: me }),
        env: {
          ENGINE_URL: 'http://engine.test:8000',
          ENGINE_TOKEN: 'a-very-secret-engine-token-of-sufficient-length',
        },
        fetchFn: async () => new Response(JSON.stringify({ jobs: [] })),
      },
    )
    expect(await r.json()).toMatchObject({
      jobs: [],
      signUpKit: { headline: 'Engineer' },
    })
    await db.delete(user).where(eq(user.id, me))
    expect(await db.select().from(signUpKit)).toHaveLength(0)
  })
})

describe('the kit helpers', () => {
  it('reads old or broken stored kits safely', () => {
    expect(kitFrom(null)).toEqual(EMPTY_KIT)
    expect(
      kitFrom({ headline: 3, skills: 'TS', extras: [{ question: 'Q' }, 'x'] }),
    ).toEqual({
      ...EMPTY_KIT,
      skills: 'TS',
      extras: [
        { question: 'Q', answer: '' },
        { question: '', answer: '' },
      ],
    })
  })

  it('counts filled fields and writes everything as text', () => {
    const kit: Kit = {
      ...EMPTY_KIT,
      headline: 'Engineer',
      skills: 'TypeScript, React',
      extras: [
        { question: 'Why?', answer: 'Because.' },
        { question: 'Blank', answer: ' ' },
      ],
    }
    expect(filledFields(kit)).toBe(2)
    expect(
      kitText(kit, {
        email: 'grace@example.com',
        phone: '',
        linkedinUrl: 'https://linkedin.com/in/grace',
        githubUrl: '',
        websiteUrl: 'https://example.dev',
      }),
    ).toBe(
      [
        'Headline: Engineer',
        'Skills: TypeScript, React',
        'Email: grace@example.com',
        'LinkedIn: https://linkedin.com/in/grace',
        'Website: https://example.dev',
        '',
        'Why?',
        'Because.',
      ].join('\n'),
    )
  })
})
