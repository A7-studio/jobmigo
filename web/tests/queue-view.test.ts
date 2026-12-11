import { describe, expect, it } from 'vitest'
import type { Job } from '#/lib/jobs-api'
import type { PreparationItem } from '#/lib/prepare-api'
import { EMPTY_QUEUE, buildQueue } from '#/lib/queue-view'

const NOW = new Date('2026-11-13T12:00:00')

const job = (over: Partial<Job> = {}): Job => ({
  id: 'j1',
  company: 'Acme',
  title: 'Flutter Engineer',
  location: null,
  sourceUrl: null,
  status: 'saved',
  kind: 'job',
  stage: 'saved',
  outcome: null,
  appliedAt: null,
  followUpOn: null,
  repliedAt: null,
  interviewedOn: null,
  priority: null,
  notes: '',
  stageChangedAt: '2026-11-10T00:00:00Z',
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
  createdAt: '2026-11-10T00:00:00Z',
  ...over,
})

const prep = (over: Partial<PreparationItem> = {}): PreparationItem => ({
  jobId: 'j1',
  trackId: 't',
  status: 'ready',
  step: 'done',
  band: 'strong',
  code: null,
  title: 'Flutter Engineer',
  company: 'Acme',
  updatedAt: '',
  ...over,
})

describe('queue view', () => {
  it('orders follow-ups, then ready, then decisions, then work in progress', () => {
    const jobs = [
      job({ id: 'a' }),
      job({ id: 'b' }),
      job({ id: 'c' }),
      job({
        id: 'd',
        stage: 'applied',
        appliedAt: '2026-11-01T00:00:00Z',
        followUpOn: '2026-11-12',
      }),
    ]
    const preps = [
      prep({ jobId: 'a', status: 'running', step: 'fit' }),
      prep({ jobId: 'b', status: 'needs_decision', band: 'poor' }),
      prep({ jobId: 'c', status: 'ready' }),
    ]
    const items = buildQueue(jobs, preps, NOW)
    expect(items.map((i) => [i.jobId, i.kind])).toEqual([
      ['d', 'followup'],
      ['c', 'ready'],
      ['b', 'decide'],
      ['a', 'preparing'],
    ])
    expect(items[0]?.note).toBe(
      'Follow-up was due 1 day ago. Applied 12 days ago',
    )
    expect(items[2]?.note).toMatch(/weak fit/)
    expect(items.every((i) => i.action !== '')).toBe(true)
  })

  it('leaves out dismissed jobs, applied ones with nothing due, and unprepared jobs', () => {
    const items = buildQueue(
      [
        job({ id: 'x', status: 'dismissed' }),
        job({ id: 'y', stage: 'applied', appliedAt: '2026-11-12T00:00:00Z' }),
        job({ id: 'z' }),
        job({ id: 'w', stage: 'interviewing' }),
      ],
      [prep({ jobId: 'x' }), prep({ jobId: 'w' })],
      NOW,
    )
    expect(items).toEqual([])
    expect(EMPTY_QUEUE).toMatch(/caught up/)
  })

  it('does not chase a job that was already rejected or won', () => {
    const due = {
      stage: 'applied' as const,
      appliedAt: '2026-11-01T00:00:00Z',
      followUpOn: '2026-11-10',
    }
    expect(buildQueue([job({ ...due, outcome: 'rejected' })], [], NOW)).toEqual(
      [],
    )
    expect(buildQueue([job({ ...due, outcome: 'offer' })], [], NOW)).toEqual([])
    expect(
      buildQueue([job({ ...due, outcome: 'no_response' })], [], NOW),
    ).toHaveLength(1)
  })

  it('asks "any news?" a week after applying when no follow-up date was set', () => {
    const item = buildQueue(
      [job({ stage: 'applied', appliedAt: '2026-11-04T00:00:00Z' })],
      [],
      NOW,
    ).at(0)
    expect(item?.kind).toBe('followup')
    expect(item?.note).toBe('Applied 9 days ago. Any news?')
    const none = buildQueue(
      [
        job({
          stage: 'applied',
          appliedAt: '2026-11-04T00:00:00Z',
          outcome: 'no_response',
        }),
      ],
      [],
      NOW,
    )
    expect(none).toEqual([])
  })
})

describe('after a reply', () => {
  it('does not ask for news about an application that was answered', () => {
    const waiting = job({ stage: 'applied', appliedAt: '2026-10-01T00:00:00Z' })
    expect(buildQueue([waiting], [], NOW)).toHaveLength(1)
    const answered = { ...waiting, repliedAt: '2026-11-01T00:00:00Z' }
    expect(buildQueue([answered], [], NOW)).toHaveLength(0)
  })
})
