import { describe, expect, it } from 'vitest'
import { close, markDone, signedUp, snooze, todayView } from '#/lib/admin-today'
import type { Entry } from '#/lib/ai-training'
import {
  STARTER_LIST,
  nameFromUrl,
  nameKey,
  parseLine,
  parseList,
} from '#/lib/ai-training-import'

const TODAY = '2026-12-29'

const entry = (id: string, patch: Partial<Entry> = {}): Entry => ({
  id,
  platform: id,
  role: '',
  status: 'applied',
  url: '',
  pay: '',
  nextStep: 'Something',
  nextStepOn: null,
  appliedOn: null,
  interviewedOn: null,
  notes: '',
  tier: null,
  kenya: 'unknown',
  lastContactOn: null,
  assessmentDueOn: null,
  updatedAt: '2026-12-28T00:00:00.000Z',
  ...patch,
})

describe('the Today view', () => {
  const list = [
    entry('late', { nextStepOn: '2026-12-20', tier: 'A' }),
    entry('test', { assessmentDueOn: TODAY, status: 'assessment_pending' }),
    entry('soon', { nextStepOn: '2027-01-02' }),
    entry('far', { nextStepOn: '2027-02-01' }),
    entry('blank', { nextStep: '' }),
    entry('silent', { lastContactOn: '2026-12-01', tier: 'B' }),
    entry('gone', { status: 'closed', nextStepOn: '2026-12-01' }),
    entry('mercor', { status: 'not_applied', tier: 'B', nextStep: '' }),
    entry('appen', { status: 'not_applied', tier: 'C', nextStep: '' }),
    entry('nokenya', {
      status: 'not_applied',
      tier: 'A',
      kenya: 'no',
      nextStep: '',
    }),
    entry('skip', { status: 'not_applied', tier: 'D', nextStep: '' }),
    entry('invite', { status: 'interview_invited' }),
  ]
  const view = todayView(list, TODAY)
  const ids = (xs: Entry[]) => xs.map((e) => e.id)

  it('splits what is late, due today and coming this week', () => {
    expect(ids(view.late)).toEqual(['late'])
    expect(ids(view.dueToday)).toEqual(['test'])
    expect(ids(view.thisWeek)).toEqual(['soon'])
  })

  it('finds started platforms with no next step, and quiet ones', () => {
    expect(ids(view.noNextStep)).toEqual(['blank'])
    const both = todayView(
      [entry('both', { nextStep: '', lastContactOn: '2026-12-01' })],
      TODAY,
    )
    expect(ids(both.quiet)).toEqual(['both'])
    expect(both.noNextStep).toEqual([])
    expect(ids(view.quiet)).toEqual(['silent'])
  })

  it('suggests sign-ups by tier, never tier D or ones closed to Kenya', () => {
    expect(ids(view.signUpNext)).toEqual(['mercor', 'appen'])
  })

  it('counts open platforms by tier, assessments and interviews', () => {
    expect(view.counts.byTier).toEqual({ A: 2, B: 2, C: 1, D: 1, none: 5 })
    expect(view.counts.assessments).toBe(1)
    expect(view.counts.interviews).toBe(1)
    expect(view.counts.quiet).toBe(1)
  })
})

describe('the Today buttons', () => {
  it('Done clears the step and a passed deadline, and notes the contact', () => {
    const done = markDone(
      entry('x', { nextStepOn: TODAY, assessmentDueOn: '2026-12-28' }),
      TODAY,
    )
    expect(done).toMatchObject({
      nextStep: '',
      nextStepOn: null,
      assessmentDueOn: null,
      lastContactOn: TODAY,
    })
    expect(done).not.toHaveProperty('id')
    expect(
      markDone(entry('y', { assessmentDueOn: '2027-01-05' }), TODAY)
        .assessmentDueOn,
    ).toBe('2027-01-05')
  })

  it('snoozes three days, closes, and records a sign-up', () => {
    expect(snooze(entry('x'), TODAY).nextStepOn).toBe('2027-01-01')
    expect(close(entry('x')).status).toBe('closed')
    expect(
      signedUp(entry('x', { status: 'not_applied' }), TODAY),
    ).toMatchObject({
      status: 'applied',
      appliedOn: TODAY,
      nextStepOn: '2027-01-05',
    })
  })
})

describe('reading a pasted list', () => {
  it('reads names, links, markdown links and tiers', () => {
    expect(parseLine('* [ ] micro1')).toEqual({
      platform: 'micro1',
      tier: null,
      url: '',
    })
    expect(parseLine('* [ ] https://www.perle.ai/experts/')).toEqual({
      platform: 'Perle',
      tier: null,
      url: 'https://www.perle.ai/experts/',
    })
    expect(parseLine('* [ ] [remoexperts](https://www.rex.zone/)')).toEqual({
      platform: 'remoexperts',
      tier: null,
      url: 'https://www.rex.zone/',
    })
    expect(
      parseLine(
        '1. Appen — [connect.appen.com/register](http://connect.appen.com/register) | $10–20/hr',
      ),
    ).toMatchObject({
      platform: 'Appen',
      url: 'http://connect.appen.com/register',
    })
    expect(parseLine('Mercor, b, https://mercor.com')).toEqual({
      platform: 'Mercor',
      tier: 'B',
      url: 'https://mercor.com',
    })
    expect(
      parseLine('* [ ] SME careers https://sme.careers/dashboard/'),
    ).toMatchObject({
      platform: 'SME careers',
      url: 'https://sme.careers/dashboard/',
    })
    expect(parseLine('   ')).toBeNull()
    expect(parseLine('* [ ]')).toBeNull()
  })

  it('names a site from its address', () => {
    expect(nameFromUrl('https://experts.afterquery.com/')).toBe('Afterquery')
    expect(nameFromUrl('not a url')).toBe('')
  })

  it('keeps the first of each name', () => {
    const rows = parseList('Sovrano\nhttps://sovrano.ai/\nTuring\n\nturing')
    expect(rows.map((r) => r.platform)).toEqual(['Sovrano', 'Turing'])
  })

  it('has a starter list with no repeats and only web links', () => {
    const keys = STARTER_LIST.map((r) => nameKey(r.platform))
    expect(new Set(keys).size).toBe(keys.length)
    for (const r of STARTER_LIST) {
      expect(r.url === '' || /^https?:\/\/\S+$/.test(r.url)).toBe(true)
      expect(r.tier).not.toBe('D')
    }
  })
})
