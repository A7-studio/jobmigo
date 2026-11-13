import { describe, expect, it } from 'vitest'
import { momentFor } from '#/lib/moments'
import {
  NEWS,
  dayFrom,
  stageChange,
  stillWaiting,
  weekSummary,
} from '#/lib/tracking-view'
import type { Job } from '#/lib/jobs-api'

const at = (stage: Job['stage'], outcome: Job['outcome'] = null) => ({
  stage,
  outcome,
})

describe('moments', () => {
  it('marks the first application once, and not later ones', () => {
    const first = momentFor(at('saved'), at('applied'), 0)
    expect(first?.kind).toBe('first_application')
    expect(first?.confetti).toBe(false)
    expect(momentFor(at('saved'), at('applied'), 3)).toBeNull()
    expect(momentFor(at('applied'), at('applied'), 0)).toBeNull()
  })

  it('uses confetti for an interview and an offer only', () => {
    expect(momentFor(at('applied'), at('interviewing'), 2)).toMatchObject({
      kind: 'interview',
      confetti: true,
    })
    expect(momentFor(at('interviewing'), at('offer'), 2)).toMatchObject({
      kind: 'offer',
      confetti: true,
    })
    expect(momentFor(at('interviewing'), at('interviewing'), 2)).toBeNull()
  })

  it('answers a rejection kindly and without cheer', () => {
    const m = momentFor(at('applied'), at('closed', 'rejected'), 2)
    expect(m?.kind).toBe('rejected')
    expect(m?.confetti).toBe(false)
    expect(m?.body).not.toMatch(/!/)
    expect(
      momentFor(at('closed', 'rejected'), at('closed', 'rejected'), 2),
    ).toBeNull()
  })

  it('never says a code or a stage name', () => {
    for (const m of [
      momentFor(at('saved'), at('applied'), 0),
      momentFor(at('applied'), at('interviewing'), 1),
      momentFor(at('applied'), at('offer'), 1),
      momentFor(at('applied'), at('closed', 'rejected'), 1),
    ]) {
      expect((m?.title ?? '') + (m?.body ?? '')).not.toMatch(/_|undefined/)
    }
  })
})

describe('after applying', () => {
  const today = new Date('2026-11-13T12:00:00')

  it('sets a follow-up a week out when applying, unless one was chosen', () => {
    expect(stageChange('applied', { followUpOn: null }, today)).toEqual({
      stage: 'applied',
      followUpOn: '2026-11-20',
    })
    expect(stageChange('applied', { followUpOn: '2026-11-15' }, today)).toEqual(
      {
        stage: 'applied',
      },
    )
    expect(stageChange('interviewing', { followUpOn: null }, today)).toEqual({
      stage: 'interviewing',
    })
  })

  it('counts days across a month end', () => {
    expect(dayFrom(new Date('2026-11-28T09:00:00'), 7)).toBe('2026-12-05')
    expect(stillWaiting(today)).toEqual({ followUpOn: '2026-11-20' })
  })

  it('has one answer for each piece of news', () => {
    expect(NEWS.interview).toEqual({
      stage: 'interviewing',
      outcome: 'interview',
    })
    expect(NEWS.rejected).toEqual({ stage: 'closed', outcome: 'rejected' })
    expect(NEWS.offer).toEqual({ stage: 'offer', outcome: 'offer' })
  })

  it('sums up the week in a line, or says nothing', () => {
    const job = (over: Partial<Job>) =>
      ({ stage: 'saved', appliedAt: null, ...over }) as Job
    expect(weekSummary([job({})], today)).toBeNull()
    expect(
      weekSummary(
        [
          job({ stage: 'applied', appliedAt: '2026-11-12T08:00:00' }),
          job({ stage: 'interviewing', appliedAt: '2026-11-08T08:00:00' }),
          job({ stage: 'applied', appliedAt: '2026-10-01T08:00:00' }),
        ],
        today,
      ),
    ).toBe('This week: 2 applications sent, 1 interview going.')
  })
})
