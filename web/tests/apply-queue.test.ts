import { sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb } from '#/server/db/client'
import { handleApplyQueue } from '#/server/apply-queue'
import {
  handleApplyLink,
  handleExtensionQueue,
  handleFill,
} from '#/server/extension/http'
import { createPairing, exchangePairing } from '#/server/extension/tokens'
import { resolveUser } from '#/server/identity'
import { mayUseApplyQueue, readyLine, startable } from '#/lib/apply-queue'
import type { QueueItem } from '#/lib/apply-queue'
import { closeDb, resetData } from './helpers'

const getSession = vi.hoisted(() => vi.fn())
vi.mock('#/lib/auth', () => ({ auth: { api: { getSession } } }))

const db = getDb()
const env = {
  ENGINE_URL: 'http://engine.test:8000',
  ENGINE_TOKEN: 'a-very-secret-engine-token-of-sufficient-length',
}
const JOB = '3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44'

async function person(role: string | null) {
  const session = {
    user: { id: 'p', email: 'p@example.com', name: 'P' },
  }
  getSession.mockResolvedValue(session)
  const row = await resolveUser(session, db)
  if (role) {
    await db.execute(
      sql`insert into staff_member (user_id, role_id)
          select ${row.id}, id from role where name = ${role}`,
    )
  }
  const { code } = await createPairing(row.id)
  return { id: row.id, token: (await exchangePairing(code, 'x')).token }
}

/** Every way in to the queue, and how many calls reached the engine. */
async function everyCall(token: string) {
  const asked: { url: string; method: string; body: unknown }[] = []
  const fetchFn = (async (url: string | URL, init?: RequestInit) => {
    asked.push({
      url: new URL(url).pathname,
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(init.body as string) : null,
    })
    return new Response('[]', {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof fetch
  const deps = { env, fetchFn }
  const request = (method: string, body?: unknown) =>
    new Request('http://app.test/x', {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  const answers = [
    await handleApplyQueue(request('GET'), deps),
    await handleExtensionQueue(request('GET'), deps),
    await handleApplyLink(
      request('POST', { jobId: JOB, url: 'https://jobs.lever.co/a/1' }),
      deps,
    ),
    await handleFill(
      request('POST', { host: 'jobs.lever.co', jobId: JOB }),
      deps,
    ),
  ]
  return { statuses: answers.map((a) => a.status), answers, asked }
}

beforeEach(async () => {
  await resetData()
  getSession.mockReset()
})
afterAll(closeDb)

describe('who may use the apply queue', () => {
  it.each([null, 'support', 'finance', 'admin'])(
    'is "not found" for %s, and nothing reaches the engine',
    async (role) => {
      const { token } = await person(role)
      const { statuses, answers, asked } = await everyCall(token)
      expect(statuses).toEqual([404, 404, 404, 404])
      expect(await answers[0].json()).toEqual({
        code: 'not_found',
        message: 'Not found.',
      })
      expect(asked).toEqual([])
    },
  )

  it('is "not found" for a guest', async () => {
    await person(null)
    getSession.mockResolvedValue({
      user: { id: 'p', email: 'p@example.com', name: 'P', isAnonymous: true },
    })
    const answer = await handleApplyQueue(new Request('http://app.test/x'))
    expect(answer.status).toBe(404)
  })

  it('works for the owner', async () => {
    const { token } = await person('owner')
    const { statuses, asked } = await everyCall(token)
    expect(statuses).toEqual([200, 200, 200, 201])
    expect(asked).toEqual([
      { url: '/internal/jobs/apply-queue', method: 'GET', body: null },
      { url: '/internal/jobs/apply-queue', method: 'GET', body: null },
      {
        url: `/internal/jobs/${JOB}/apply-link`,
        method: 'PUT',
        body: { url: 'https://jobs.lever.co/a/1' },
      },
      {
        url: '/internal/autofill/fills',
        method: 'POST',
        body: { host: 'jobs.lever.co', jobId: JOB },
      },
    ])
  })

  it('refuses a job id that is not one', async () => {
    const { token } = await person('owner')
    const answer = await handleApplyLink(
      new Request('http://app.test/x', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify({ jobId: '../../x', url: 'https://a.co' }),
      }),
      { env },
    )
    expect(answer.status).toBe(422)
  })

  it('shows on Today only with the permission', () => {
    expect(mayUseApplyQueue({ staff: null })).toBe(false)
    expect(mayUseApplyQueue({ staff: { permissions: ['users.read'] } })).toBe(
      false,
    )
    expect(
      mayUseApplyQueue({ staff: { permissions: ['apply_queue.use'] } }),
    ).toBe(true)
  })
})

it('leaves out jobs whose CV needs fixing from what can start', () => {
  const item = (jobId: string, fixFirst: boolean): QueueItem => ({
    jobId,
    title: 'T',
    company: 'C',
    location: null,
    url: 'https://x.co',
    band: null,
    fixFirst,
  })
  expect(startable([item('a', true), item('b', false)])).toHaveLength(1)
  expect(readyLine(1)).toBe('1 job ready to apply')
  expect(readyLine(0)).toBe('0 jobs ready to apply')
})
