import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { filterEntries, sortEntries } from '#/lib/ai-training'
import type { Entry } from '#/lib/ai-training'
import { handleAccountExport } from '#/server/account'
import {
  handleAiTrainingCreate,
  handleAiTrainingDelete,
  handleAiTrainingList,
  handleAiTrainingUpdate,
} from '#/server/admin/ai-training'
import { getDb } from '#/server/db/client'
import { aiOpportunity, authUser, user } from '#/server/db/schema'
import { PermissionDeniedError } from '#/server/errors'
import { closeDb, resetData } from './helpers'

vi.mock('#/lib/auth', () => ({
  auth: { api: { getSession: async () => null } },
}))

const db = getDb()
const URL_ = 'http://app.test/api/admin/ai-training'
const send = (method: string, body?: unknown, query = '') =>
  new Request(`${URL_}${query}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
const as = (id: string) => ({ db, requireStaff: async () => ({ id }) })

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

const listed = async (id: string) => {
  const r = await handleAiTrainingList(send('GET'), as(id))
  return ((await r.json()) as { entries: Entry[] }).entries
}

const add = async (id: string, body: object) => {
  const r = await handleAiTrainingCreate(send('POST', body), as(id))
  return { status: r.status, id: ((await r.json()) as { id: string }).id }
}

beforeEach(resetData)
afterAll(closeDb)

describe('the AI training tracker', () => {
  it('refuses anyone who is not allowed, and stores nothing', async () => {
    const requireStaff = async () => {
      throw new PermissionDeniedError()
    }
    const body = { platform: 'micro1', status: 'applied' }
    for (const response of [
      await handleAiTrainingList(send('GET'), { db, requireStaff }),
      await handleAiTrainingCreate(send('POST', body), { db, requireStaff }),
    ]) {
      expect(response.status).toBe(403)
    }
    expect(await db.select().from(aiOpportunity)).toHaveLength(0)
  })

  it('refuses a visitor with no session', async () => {
    const response = await handleAiTrainingList(send('GET'), { db })
    expect(response.status).toBe(401)
  })

  it('adds, changes and removes an entry', async () => {
    const me = await person('me')
    const made = await add(me, {
      platform: ' micro1 ',
      status: 'interview_invited',
      nextStep: 'Take the interview',
      nextStepOn: '2026-12-12',
    })
    expect(made.status).toBe(201)
    expect(await listed(me)).toMatchObject([
      { platform: 'micro1', role: '', nextStepOn: '2026-12-12' },
    ])

    const changed = await handleAiTrainingUpdate(
      send('PUT', {
        id: made.id,
        platform: 'micro1',
        status: 'interviewed',
        interviewedOn: '2026-12-11',
      }),
      as(me),
    )
    expect(changed.status).toBe(200)
    expect(await listed(me)).toMatchObject([
      { status: 'interviewed', interviewedOn: '2026-12-11', nextStep: '' },
    ])

    const gone = await handleAiTrainingDelete(
      send('DELETE', undefined, `?id=${made.id}`),
      as(me),
    )
    expect(gone.status).toBe(204)
    expect(await listed(me)).toEqual([])
  })

  it("never shows, changes or removes another person's entry", async () => {
    const me = await person('me')
    const other = await person('other')
    const theirs = await add(other, { platform: 'G2i', status: 'applied' })

    expect(await listed(me)).toEqual([])
    const change = await handleAiTrainingUpdate(
      send('PUT', { id: theirs.id, platform: 'x', status: 'closed' }),
      as(me),
    )
    const remove = await handleAiTrainingDelete(
      send('DELETE', undefined, `?id=${theirs.id}`),
      as(me),
    )
    expect([change.status, remove.status]).toEqual([404, 404])
    expect(await listed(other)).toMatchObject([{ platform: 'G2i' }])
  })

  it.each([
    { platform: '  ', status: 'applied' },
    { platform: 'micro1', status: 'hired' },
    { platform: 'micro1', status: 'applied', url: 'javascript:alert(1)' },
    { platform: 'micro1', status: 'applied', nextStepOn: '12/12/2026' },
    { platform: 'micro1', status: 'applied', nextStepOn: '2026-02-30' },
  ])('refuses a bad entry %#', async (body) => {
    const me = await person('me')
    const r = await handleAiTrainingCreate(send('POST', body), as(me))
    expect(r.status).toBe(422)
    expect(await db.select().from(aiOpportunity)).toHaveLength(0)
  })

  it("is in the person's data export, and goes with the account", async () => {
    const me = await person('me')
    await add(me, { platform: 'Turing', status: 'applied' })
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
      aiTraining: [{ platform: 'Turing' }],
    })

    await db.delete(user).where(eq(user.id, me))
    expect(await db.select().from(aiOpportunity)).toHaveLength(0)
  })
})

const entry = (id: string, patch: Partial<Entry> = {}): Entry => ({
  id,
  platform: id,
  role: '',
  status: 'applied',
  url: '',
  pay: '',
  nextStep: '',
  nextStepOn: null,
  appliedOn: null,
  interviewedOn: null,
  notes: '',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...patch,
})

describe('the tracker list', () => {
  const entries = [
    entry('old'),
    entry('failed', {
      status: 'assessment_failed',
      nextStepOn: '2026-12-01',
    }),
    entry('later', { nextStepOn: '2026-12-20' }),
    entry('fresh', { updatedAt: '2026-12-09T00:00:00.000Z' }),
    entry('soon', { nextStepOn: '2026-12-11' }),
    entry('talked', {
      status: 'waiting_for_work',
      interviewedOn: '2026-12-04',
    }),
  ]

  it('puts the soonest next step first and finished entries last', () => {
    expect(sortEntries(entries).map((e) => e.id)).toEqual([
      'soon',
      'later',
      'fresh',
      'old',
      'talked',
      'failed',
    ])
  })

  it('splits by whether the interview happened', () => {
    expect(filterEntries(entries, 'interviewed').map((e) => e.id)).toEqual([
      'talked',
    ])
    expect(filterEntries(entries, 'not_interviewed')).toHaveLength(5)
    expect(filterEntries(entries, 'all')).toHaveLength(6)
  })
})
