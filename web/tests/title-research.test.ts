import { afterEach, describe, expect, it, vi } from 'vitest'
import { getResearch, setPick, startResearch } from '#/lib/title-research-api'
import {
  caution,
  inPostings,
  researchError,
  studyAction,
} from '#/lib/title-research-view'
import type { TitleResearch } from '#/lib/title-research-view'
import {
  handlePick,
  handleResearch,
  handleResearchStart,
} from '#/server/tracks/http'

const getSession = vi.fn()
vi.mock('#/lib/auth', () => ({ auth: { api: { getSession } } }))

const USER = '3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44'
const ID = '9a1c2d3e-4b5f-4a6b-8c7d-0e1f2a3b4c5d'
const JOB = '1b2c3d4e-5f60-4718-8293-a4b5c6d7e8f9'
const TOKEN = 'a-very-secret-engine-token-of-sufficient-length'
const env = { ENGINE_URL: 'http://engine.test:8000', ENGINE_TOKEN: TOKEN }
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })
const request = (method: string) => new Request('http://app.test/x', { method })

afterEach(() => {
  getSession.mockReset()
})

const research = (over: Partial<TitleResearch> = {}): TitleResearch => ({
  trackId: ID,
  limit: 25,
  picks: [{ jobId: JOB, title: 'Engineer', company: 'Acme' }],
  status: 'none',
  code: null,
  outOfDate: false,
  result: null,
  ...over,
})
const result = (analysed: number, picked = analysed) => ({
  analysed,
  picked,
  problems: [],
  skills: [],
})

describe('title research handlers', () => {
  it('need a session', async () => {
    getSession.mockResolvedValue(null)
    const fetchFn = vi.fn()
    const answers = await Promise.all([
      handleResearch(request('GET'), ID, { fetchFn, env }),
      handleResearchStart(request('POST'), ID, { fetchFn, env }),
      handlePick(request('PUT'), ID, JOB, true, { fetchFn, env }),
    ])
    expect(answers.map((a) => a.status)).toEqual([401, 401, 401])
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('forward to the engine and refuse a bad id before it', async () => {
    const calls: string[] = []
    const fetchFn = vi.fn(async (url: string, init: RequestInit) => {
      calls.push(`${init.method} ${new URL(url).pathname}`)
      return reply({})
    })
    const deps = { requireUser: async () => ({ id: USER }), fetchFn, env }
    await handleResearch(request('GET'), ID, deps)
    await handleResearchStart(request('POST'), ID, deps)
    await handlePick(request('PUT'), ID, JOB, true, deps)
    await handlePick(request('DELETE'), ID, JOB, false, deps)
    expect(calls).toEqual([
      `GET /internal/tracks/${ID}/research`,
      `POST /internal/tracks/${ID}/research`,
      `PUT /internal/tracks/${ID}/picks/${JOB}`,
      `DELETE /internal/tracks/${ID}/picks/${JOB}`,
    ])
    const bad = await handlePick(request('PUT'), ID, '../x', true, deps)
    expect(bad.status).toBe(404)
    expect(calls).toHaveLength(4)
  })
})

describe('title research client', () => {
  it('calls our own routes and returns a safe error code', async () => {
    const fetchFn = vi.fn(
      async (_path: string | URL | Request, _init?: RequestInit) =>
        reply({ code: 'too_many_picks' }, 409),
    )
    const answer = await setPick(ID, JOB, true, { fetchFn })
    await getResearch(ID, { fetchFn })
    await startResearch(ID, { fetchFn })
    expect(answer).toMatchObject({ ok: false, code: 'too_many_picks' })
    expect(fetchFn.mock.calls.map((c) => [c[1]?.method, c[0]])).toEqual([
      ['PUT', `/api/tracks/${ID}/picks/${JOB}`],
      ['GET', `/api/tracks/${ID}/research`],
      ['POST', `/api/tracks/${ID}/research`],
    ])
  })
})

describe('title research words', () => {
  it('offers one button only when there is something to start', () => {
    expect(studyAction(research({ picks: [] }))).toBeNull()
    expect(studyAction(research())).toBe('Study these jobs')
    expect(studyAction(research({ status: 'running' }))).toBeNull()
    expect(studyAction(research({ status: 'failed' }))).toBe('Try again')
    expect(studyAction(research({ status: 'ready' }))).toBeNull()
    expect(studyAction(research({ status: 'ready', outOfDate: true }))).toBe(
      'Study again',
    )
    const ready = (analysed: number, picked: number) =>
      research({ status: 'ready', result: result(analysed, picked) })
    expect(studyAction(ready(3, 3))).toBeNull()
    expect(studyAction(ready(2, 3))).toBe('Study again')
  })

  it('says before the first study that few jobs are marked', () => {
    const marked = (n: number) =>
      research({
        picks: Array.from({ length: n }, (_, i) => ({
          jobId: String(i),
          title: 'Engineer',
          company: 'Acme',
        })),
      })
    expect(caution(marked(0))).toBeNull()
    expect(caution(marked(3))).toBe(
      'Only 3 marked. Mark at least 10 before relying on the counts.',
    )
    expect(caution(marked(10))).toBeNull()
  })

  it('warns below ten postings and about unread ones', () => {
    expect(caution(research({ result: result(10) }))).toBeNull()
    // Twelve were marked, so asking to mark ten would be wrong.
    expect(caution(research({ result: result(9, 12) }))).toBe(
      'Only 9 read, so treat these counts with care. 3 could not be read.',
    )
    expect(caution(research({ result: result(9) }))).toContain('at least 10')
    expect(caution(research({ result: result(11, 13) }))).toBe(
      '2 could not be read.',
    )
  })

  it('has a plain sentence for every case', () => {
    expect(inPostings(1, 1)).toBe('In 1 of 1 posting')
    expect(inPostings(2, 3)).toBe('In 2 of 3 postings')
    expect(researchError('quota_reached')).toContain('allowance')
    expect(researchError('something_new')).toContain('Nothing was lost')
  })
})
