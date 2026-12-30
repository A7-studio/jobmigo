import { describe, expect, it, vi } from 'vitest'
import type { Entry } from '#/lib/ai-training'
import {
  applicationsByWeek,
  byStatus,
  dueFollowUps,
  interviewsDone,
  replyShare,
} from '#/lib/analytics-view'
import type { Job } from '#/lib/jobs-api'
import { handleOutreachSummary } from '#/server/admin/http'
import { PermissionDeniedError } from '#/server/errors'

vi.mock('#/lib/auth', () => ({
  auth: { api: { getSession: async () => null } },
}))

const job = (id: string, patch: Partial<Job> = {}): Job => ({
  id,
  company: id,
  title: 'Engineer',
  location: null,
  sourceUrl: null,
  status: 'saved',
  kind: 'job',
  stage: 'applied',
  outcome: null,
  appliedAt: null,
  followUpOn: null,
  repliedAt: null,
  interviewedOn: null,
  priority: null,
  notes: '',
  stageChangedAt: '2026-12-01T09:00:00Z',
  flag: 'ok',
  findings: {
    instructionLike: 0,
    invisibleInWords: 0,
    tagCharacters: 0,
    invisibleText: 0,
    mixedScriptWords: 0,
    hiddenBlocks: 0,
    hiddenUrls: 0,
  },
  createdAt: '2026-12-01T09:00:00Z',
  ...patch,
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
  tier: null,
  kenya: 'unknown',
  lastContactOn: null,
  assessmentDueOn: null,
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...patch,
})

// A Thursday.
const TODAY = new Date(2026, 11, 10)

describe('analytics counting', () => {
  it('groups applications into weeks that start on Monday', () => {
    const weeks = applicationsByWeek(
      [
        job('mon', { appliedAt: '2026-12-07T09:00:00Z' }),
        job('thu', { appliedAt: '2026-12-10T09:00:00Z' }),
        job('sun', { appliedAt: '2026-12-06T09:00:00Z' }),
        job('too-old', { appliedAt: '2026-01-01T09:00:00Z' }),
        job('never'),
      ],
      TODAY,
      3,
    )
    expect(weeks).toEqual([
      { start: '2026-11-23', count: 0 },
      { start: '2026-11-30', count: 1 },
      { start: '2026-12-07', count: 2 },
    ])
  })

  it('counts replies only among applications', () => {
    expect(
      replyShare([
        job('a', {
          appliedAt: '2026-12-01T09:00:00Z',
          repliedAt: '2026-12-02T09:00:00Z',
        }),
        job('b', { appliedAt: '2026-12-01T09:00:00Z' }),
        job('c', { appliedAt: '2026-12-01T09:00:00Z' }),
        job('not-applied', { repliedAt: '2026-12-02T09:00:00Z' }),
      ]),
    ).toEqual({ applied: 3, replied: 1, percent: 33 })
    expect(replyShare([])).toEqual({ applied: 0, replied: 0, percent: 0 })
  })

  it('lists interviews from jobs and AI training, newest first', () => {
    const found = interviewsDone(
      [job('Greenspoon', { interviewedOn: '2026-12-03' }), job('none')],
      [entry('micro1', { interviewedOn: '2026-12-04' }), entry('G2i')],
    )
    expect(found.map((i) => [i.name, i.day, i.jobId])).toEqual([
      ['micro1', '2026-12-04', null],
      ['Greenspoon, Engineer', '2026-12-03', 'Greenspoon'],
    ])
  })

  it('lists due follow-ups, longest waiting first, without dismissed jobs', () => {
    const due = dueFollowUps(
      [
        job('today', { followUpOn: '2026-12-10' }),
        job('old', { followUpOn: '2026-11-20' }),
        job('later', { followUpOn: '2026-12-20' }),
        job('dismissed', { followUpOn: '2026-11-01', status: 'dismissed' }),
        job('closed', { followUpOn: '2026-11-01', stage: 'closed' }),
      ],
      TODAY,
    )
    expect(due.map((j) => j.id)).toEqual(['old', 'today'])
  })

  it('groups AI training by status and leaves empty ones out', () => {
    const groups = byStatus([
      entry('a', { status: 'assessment_failed' }),
      entry('b', { status: 'assessment_pending' }),
      entry('c', { status: 'assessment_pending' }),
    ])
    expect(groups.map((g) => [g.status, g.entries.length])).toEqual([
      ['assessment_pending', 2],
      ['assessment_failed', 1],
    ])
  })

  it('refuses the message counts to anyone who is not allowed', async () => {
    const fetchFn = vi.fn()
    const response = await handleOutreachSummary(
      new Request('http://app.test/api/admin/outreach-summary'),
      {
        fetchFn,
        requireStaff: async () => {
          throw new PermissionDeniedError()
        },
      },
    )
    expect(response.status).toBe(403)
    expect(fetchFn).not.toHaveBeenCalled()
  })
})
