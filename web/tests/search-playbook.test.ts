import { describe, expect, it, vi } from 'vitest'
import type { SentMessage, Targets } from '#/lib/analytics-api'
import {
  paceHints,
  reviewBy,
  reviewHint,
  weekProgress,
  weekdaysSoFar,
} from '#/lib/analytics-view'
import type { Job } from '#/lib/jobs-api'
import {
  followUpNote,
  notHiring,
  outcomeLabel,
  priorityEffort,
  priorityLabel,
} from '#/lib/tracking-view'
import { handleSentMessages, handleTargets } from '#/server/admin/http'
import { PermissionDeniedError } from '#/server/errors'

vi.mock('#/lib/auth', () => ({
  auth: { api: { getSession: async () => null } },
}))

const job = (id: string, patch: Partial<Job> = {}): Job =>
  ({
    id,
    company: id,
    title: 'Engineer',
    status: 'saved',
    stage: 'applied',
    outcome: null,
    appliedAt: null,
    followUpOn: null,
    repliedAt: null,
    interviewedOn: null,
    priority: null,
    createdAt: '2026-12-01T09:00:00Z',
    ...patch,
  }) as Job

const TARGETS: Targets = { foundPerWeek: 15, sentPerWeekday: 3, goalTotal: 100 }
// A Thursday: Monday to Thursday is four weekdays.
const TODAY = new Date(2026, 11, 10)
const sent = (
  jobId: string,
  channel: SentMessage['channel'],
  kind = 'intro',
  sentAt = '2026-12-08T09:00:00Z',
): SentMessage => ({ jobId, channel, kind, sentAt })

describe('follow-up wording', () => {
  const base = { stage: 'applied', followUpOn: '2026-12-10' } as const

  it('keeps the plain words before any follow-up was sent', () => {
    expect(followUpNote(base, TODAY)?.text).toBe('Follow up today')
    expect(followUpNote({ ...base, followUpsSent: 0 }, TODAY)?.text).toBe(
      'Follow up today',
    )
  })

  it('names the step once the sequence has begun', () => {
    expect(followUpNote({ ...base, followUpsSent: 1 }, TODAY)?.text).toBe(
      'Follow-up 2 of 3 due today',
    )
    expect(followUpNote({ ...base, followUpsSent: 2 }, TODAY)?.text).toBe(
      'Final message due today',
    )
    expect(
      followUpNote(
        { ...base, followUpsSent: 1, followUpOn: '2026-12-08' },
        TODAY,
      ),
    ).toEqual({ text: 'Follow-up 2 of 3 was due 2 days ago', due: true })
    expect(
      followUpNote(
        { ...base, followUpsSent: 1, followUpOn: '2026-12-13' },
        TODAY,
      )?.text,
    ).toBe('Follow-up 2 of 3 due in 3 days')
  })

  it('stays quiet once a reply has stopped the sequence, but not a check-back', () => {
    const replied = { ...base, repliedAt: '2026-12-09T09:00:00Z' }
    expect(followUpNote(replied, TODAY)).toBeNull()
    expect(followUpNote({ ...replied, outcome: 'not_now' }, TODAY)?.due).toBe(
      true,
    )
  })
})

describe('the words and defaults', () => {
  it('names the priorities and what each deserves', () => {
    expect(priorityLabel(1)).toBe('Top pick')
    expect(priorityLabel(3)).toBe('Long shot')
    expect(priorityEffort(2)).toContain('targeted message')
    expect(outcomeLabel('not_now')).toBe('Not hiring now')
  })

  it('sets a check-back day a month away for "not hiring now"', () => {
    expect(notHiring(TODAY)).toEqual({
      outcome: 'not_now',
      followUpOn: '2027-01-09',
    })
  })
})

describe('weekly progress', () => {
  it('counts weekdays from Monday and stops at Friday', () => {
    expect(weekdaysSoFar(new Date(2026, 11, 7))).toBe(1) // Monday
    expect(weekdaysSoFar(TODAY)).toBe(4) // Thursday
    expect(weekdaysSoFar(new Date(2026, 11, 12))).toBe(5) // Saturday
    expect(weekdaysSoFar(new Date(2026, 11, 13))).toBe(5) // Sunday
  })

  it('measures this week against the targets and all of it against the goal', () => {
    const progress = weekProgress(
      [
        job('a', { priority: 1, createdAt: '2026-12-08T09:00:00Z' }),
        job('b', { priority: 2, createdAt: '2026-12-07T09:00:00Z' }),
        job('c', { priority: 3, createdAt: '2026-12-08T09:00:00Z' }),
        job('d', { createdAt: '2026-12-08T09:00:00Z' }),
        job('e', { priority: 1, createdAt: '2026-11-01T09:00:00Z' }),
        job('f', { priority: 2, appliedAt: '2026-12-09T09:00:00Z' }),
        job('g', { priority: 3, appliedAt: '2026-12-09T09:00:00Z' }),
        job('h', { appliedAt: '2026-11-20T09:00:00Z' }),
      ],
      [
        sent('a', 'email', 'follow_up', '2026-12-09T09:00:00Z'),
        sent('a', 'email', 'follow_up', '2026-12-01T09:00:00Z'),
        sent('a', 'email', 'intro', '2026-12-09T09:00:00Z'),
      ],
      TARGETS,
      TODAY,
    )
    expect(progress).toEqual({
      found: 2, // a and b: created this week, Top pick or Good fit
      foundTarget: 15,
      sent: 2,
      sentTarget: 12,
      followUps: 1,
      qualifiedApplied: 1,
      goal: 100,
    })
  })
})

describe('the weekly review', () => {
  const applied = { appliedAt: '2026-12-01T09:00:00Z' }

  it('groups applications by priority and leaves empty groups out', () => {
    const rows = reviewBy(
      [
        job('a', {
          ...applied,
          priority: 1,
          repliedAt: '2026-12-02T09:00:00Z',
        }),
        job('b', { ...applied, priority: 1 }),
        job('c', { ...applied }),
        job('not-applied', { priority: 2 }),
      ],
      [],
      'priority',
    )
    expect(rows.map((r) => [r.label, r.applied, r.replied, r.percent])).toEqual(
      [
        ['Top pick', 2, 1, 50],
        ['Not decided', 1, 0, 0],
      ],
    )
  })

  it('groups by the channel of the first message sent', () => {
    const rows = reviewBy(
      [
        job('a', { ...applied, stage: 'interviewing' }),
        job('b', { ...applied }),
        job('c', { ...applied, stage: 'offer' }),
      ],
      [sent('a', 'linkedin'), sent('a', 'email'), sent('b', 'email')],
      'channel',
    )
    expect(
      rows.map((r) => [r.label, r.applied, r.messaged, r.interviews, r.offers]),
    ).toEqual([
      ['Email', 1, 1, 0, 0],
      ['LinkedIn', 1, 1, 1, 0],
      ['No message', 1, 0, 1, 1],
    ])
  })

  it('says it is too early below 20 applications', () => {
    const row = {
      applied: 19,
      replied: 0,
      percent: 0,
      interviews: 0,
      offers: 0,
    }
    expect(reviewHint({ ...row, group: 'x', label: 'x', messaged: 0 })).toBe(
      'Too early to judge (19 of 20).',
    )
  })

  it('gives one plain hint from the numbers once there are 20', () => {
    const row = {
      group: 'x',
      label: 'x',
      applied: 20,
      messaged: 20,
      replied: 0,
      percent: 0,
      interviews: 0,
      offers: 0,
    }
    expect(reviewHint(row)).toContain('emails arrive')
    expect(reviewHint({ ...row, replied: 3, percent: 15 })).toContain(
      'specific feedback',
    )
    expect(
      reviewHint({ ...row, replied: 3, percent: 15, interviews: 2 }),
    ).toContain('Practise interviews')
    expect(
      reviewHint({ ...row, replied: 3, percent: 15, interviews: 2, offers: 1 }),
    ).toBeNull()
  })
})

describe('pace hints', () => {
  it('speaks only when two weeks running fell short', () => {
    const none = paceHints([], TARGETS, TODAY)
    expect(none).toHaveLength(2)
    const sentWeek = (day: string) =>
      Array.from({ length: 15 }, (_, i) =>
        job(`${day}-${i}`, {
          appliedAt: `${day}T09:00:00Z`,
          priority: 1,
          createdAt: `${day}T09:00:00Z`,
        }),
      )
    const enough = [...sentWeek('2026-11-24'), ...sentWeek('2026-12-01')]
    expect(paceHints(enough, TARGETS, TODAY)).toEqual([])
  })
})

describe('the staff routes', () => {
  const refuse = {
    requireStaff: async () => {
      throw new PermissionDeniedError()
    },
  }

  it('refuse anyone who is not allowed', async () => {
    const fetchFn = vi.fn()
    for (const handler of [handleTargets, handleSentMessages]) {
      const response = await handler(new Request('http://app.test/x'), {
        fetchFn,
        ...refuse,
      })
      expect(response.status).toBe(403)
    }
    const put = await handleTargets(
      new Request('http://app.test/x', {
        method: 'PUT',
        body: JSON.stringify(TARGETS),
      }),
      { fetchFn, ...refuse },
    )
    expect(put.status).toBe(403)
    expect(fetchFn).not.toHaveBeenCalled()
  })
})
