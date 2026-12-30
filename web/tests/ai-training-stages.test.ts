import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { inputOf } from '#/lib/ai-training'
import type { Entry, Status } from '#/lib/ai-training'
import { NO_STAGES, nextStages, tierFunnel } from '#/lib/ai-training-stages'
import {
  handleAiTrainingCreate,
  handleAiTrainingList,
  handleAiTrainingUpdate,
} from '#/server/admin/ai-training'
import { getDb } from '#/server/db/client'
import { authUser, user } from '#/server/db/schema'
import { closeDb, resetData } from './helpers'

vi.mock('#/lib/auth', () => ({
  auth: { api: { getSession: async () => null } },
}))

const day = '2026-03-10'
const entry = (over: Partial<Entry>): Entry => ({
  id: over.platform ?? 'x',
  platform: 'x',
  role: '',
  status: 'not_applied',
  url: '',
  pay: '',
  nextStep: '',
  nextStepOn: null,
  appliedOn: null,
  interviewedOn: null,
  notes: '',
  tier: 'A',
  kenya: 'unknown',
  lastContactOn: null,
  assessmentDueOn: null,
  updatedAt: '2026-03-01T00:00:00Z',
  ...over,
})

describe('stage days', () => {
  it('notes each stage the first time and keeps them on close', () => {
    const sent = nextStages('applied', 'assessment_pending', NO_STAGES, day)
    expect(sent).toEqual({ ...NO_STAGES, firstReplyOn: day, assessedOn: day })
    const passed = nextStages(
      'assessment_pending',
      'assessment_passed',
      sent,
      '2026-03-12',
    )
    expect(passed.passedOn).toBe('2026-03-12')
    expect(passed.firstReplyOn).toBe(day)
    expect(nextStages('assessment_passed', 'closed', passed, day)).toEqual(
      passed,
    )
    expect(nextStages('working', 'closed', NO_STAGES, day)).toEqual({
      ...NO_STAGES,
      assessedOn: day,
      passedOn: day,
      workedOn: day,
    })
  })

  it('takes back stages when a status moves back', () => {
    const working = nextStages('applied', 'working', NO_STAGES, day)
    expect(working.workedOn).toBe(day)
    expect(
      nextStages('working', 'assessment_pending', working, day),
    ).toMatchObject({ passedOn: null, workedOn: null, assessedOn: day })
    expect(nextStages('working', 'applied', working, day)).toEqual(NO_STAGES)
  })

  it('notes no reply day for a new entry, whose past is unknown', () => {
    expect(nextStages(null, 'working', NO_STAGES, day).firstReplyOn).toBeNull()
  })
})

describe('the funnel by tier', () => {
  it('counts how far each tier got, with pass rate and reply days', () => {
    const rows = tierFunnel([
      entry({
        platform: 'a',
        status: 'working',
        appliedOn: '2026-03-01',
        firstReplyOn: '2026-03-03',
      }),
      entry({
        platform: 'b',
        status: 'assessment_failed',
        appliedOn: '2026-03-01',
        firstReplyOn: '2026-03-09',
      }),
      entry({ platform: 'c', status: 'closed', appliedOn: '2026-03-01' }),
      entry({ platform: 'd', status: 'closed' }),
      entry({ platform: 'e', status: 'closed', passedOn: day }),
      entry({ platform: 'f', tier: null, status: 'interview_invited' }),
    ])
    expect(rows).toEqual([
      {
        tier: 'A',
        tracked: 5,
        applied: 4,
        assessed: 3,
        passed: 2,
        working: 1,
        failed: 1,
        passRate: 67,
        replyDays: 5,
      },
      {
        tier: null,
        tracked: 1,
        applied: 1,
        assessed: 1,
        passed: 0,
        working: 0,
        failed: 0,
        passRate: null,
        replyDays: null,
      },
    ])
  })
})

describe('saving an entry', () => {
  beforeEach(resetData)
  afterAll(closeDb)

  it('records the stages on the server, whatever the browser sends', async () => {
    const db = getDb()
    await db.insert(authUser).values({
      id: 's',
      name: 'P',
      email: 's@example.com',
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    const [row] = await db
      .insert(user)
      .values({ authSubject: 's', email: 's@example.com' })
      .returning()
    const deps = {
      db,
      requireStaff: async () => ({ id: (row as { id: string }).id }),
    }
    const url = 'http://app.test/api/admin/ai-training'
    const send = (method: string, body?: unknown) =>
      new Request(url, {
        method,
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
    const listed = async () =>
      (
        (await (await handleAiTrainingList(send('GET'), deps)).json()) as {
          entries: Entry[]
        }
      ).entries[0]

    await handleAiTrainingCreate(
      send('POST', { platform: 'G2i', status: 'applied', url: '' }),
      deps,
    )
    const put = async (status: Status) => {
      const now = await listed()
      const body = {
        ...inputOf(now),
        id: now.id,
        status,
        passedOn: '2000-01-01',
      }
      expect(
        (await handleAiTrainingUpdate(send('PUT', body), deps)).status,
      ).toBe(200)
      return listed()
    }
    const pending = await put('assessment_pending')
    expect(pending.firstReplyOn).not.toBeNull()
    expect(pending.passedOn).toBeNull()
    const closed = await put('closed')
    expect(closed.assessedOn).toBe(pending.assessedOn)
  })
})
