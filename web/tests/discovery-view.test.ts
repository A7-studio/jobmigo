import { describe, expect, it } from 'vitest'
import type {
  DiscoveryRun,
  DiscoverySettings,
  Match,
} from '#/lib/discovery-api'
import {
  checkSettings,
  discoveryCopy,
  KENYA_BOARDS,
  fitWords,
  groupByDay,
  looksFor,
  parseList,
  runNote,
  postedNote,
  runSummary,
  setCloseTitle,
  sourceLabel,
} from '#/lib/discovery-view'

const settings: DiscoverySettings = {
  enabled: true,
  runHour: 7,
  timezone: 'Africa/Nairobi',
  sources: ['remotive'],
  boards: [],
  extraTerms: [],
  maxAgeDays: 14,
  openToRelocating: false,
  skippedTitles: [],
}

const match = (over: Partial<Match> = {}): Match => ({
  id: 'm',
  trackId: 't',
  jobId: null,
  source: 'remotive',
  company: 'Acme',
  title: 'Flutter Engineer',
  location: null,
  url: 'https://example.com',
  salary: null,
  postedAt: null,
  state: 'new',
  score: 60,
  reach: 3,
  reasons: [],
  filterReason: null,
  foundAt: '2026-11-12T08:00:00',
  snippet: '',
  facts: { workMode: null, level: null, jobType: null, place: null },
  ...over,
})

const run = (over: Partial<DiscoveryRun> = {}): DiscoveryRun => ({
  id: 'r',
  trigger: 'manual',
  status: 'done',
  startedAt: '',
  finishedAt: '',
  fetched: 120,
  added: 6,
  filtered: 2,
  problems: [],
  ...over,
})

describe('discovery view', () => {
  it('says how well a match fits in words', () => {
    expect(fitWords(80)).toBe('Strong match')
    expect(fitWords(55)).toBe('Good match')
    expect(fitWords(35)).toBe('Possible match')
    expect(fitWords(0)).toBe('Not in your roles')
  })

  it('puts what was found today first, best fit first, in your own day', () => {
    const now = new Date('2026-11-12T20:00:00')
    const groups = groupByDay(
      [
        match({ id: 'old', foundAt: '2026-11-10T09:00:00', score: 99 }),
        match({ id: 'low', score: 40 }),
        match({ id: 'high', score: 90 }),
      ],
      now,
    )
    expect(groups.today.map((m) => m.id)).toEqual(['high', 'low'])
    expect(groups.earlier.map((m) => m.id)).toEqual(['old'])
  })

  it('words how old a posting is, or says nothing without a date', () => {
    const now = new Date('2026-11-12T12:00:00')
    expect(postedNote(null, now)).toBeNull()
    expect(postedNote('not a date', now)).toBeNull()
    expect(postedNote('2026-11-12T08:00:00', now)).toBe('Posted today')
    expect(postedNote('2026-11-11T08:00:00', now)).toBe('Posted yesterday')
    expect(postedNote('2026-11-07T08:00:00', now)).toBe('Posted 5 days ago')
  })

  it('summarises a run in a sentence', () => {
    expect(runSummary(run())).toBe(
      'Checked 120 postings: 6 new matches and 2 hidden by your rules.',
    )
    expect(runSummary(run({ added: 1, filtered: 0 }))).toBe(
      'Checked 120 postings: 1 new match.',
    )
    expect(runSummary(run({ added: 0, filtered: 0 }))).toContain(
      'no new matches',
    )
    expect(runSummary(run({ status: 'failed' }))).toBe(
      'The last search did not finish.',
    )
  })

  it('splits a typed list on commas and lines, without blanks or repeats', () => {
    expect(parseList('Payments, fintech\n mobile ,, PAYMENTS')).toEqual([
      'Payments',
      'fintech',
      'mobile',
    ])
  })

  it('checks the settings form before it is sent', () => {
    const ok = checkSettings(settings, 'payments, fintech', 'GreenHouse:Stripe')
    expect(ok).toEqual({
      ok: true,
      settings: {
        ...settings,
        extraTerms: ['payments', 'fintech'],
        boards: ['greenhouse:stripe'],
      },
    })
    const bad = checkSettings(settings, '', 'workday:acme')
    expect(bad.ok).toBe(false)
    expect(checkSettings(settings, 'a,b,c,d,e,f,g,h,i', '').ok).toBe(false)
    expect(checkSettings(settings, 'x'.repeat(41), '').ok).toBe(false)
  })

  it('accepts every preset Kenya board and names the new sources', () => {
    const all = KENYA_BOARDS.map((b) => b.board).join('\n')
    const ok = checkSettings(settings, '', all)
    expect(ok.ok).toBe(true)
    expect(checkSettings(settings, '', 'ashby:ramp').ok).toBe(true)
    expect(sourceLabel('reliefweb')).toBe('ReliefWeb')
    expect(sourceLabel('ashby')).toBe('Ashby')
  })

  it('names sources and shows calm copy for errors', () => {
    expect(sourceLabel('remoteok')).toBe('Remote OK')
    expect(sourceLabel('mystery')).toBe('A job board')
    expect(discoveryCopy('already_running').title).toMatch(/already running/)
    expect(discoveryCopy('weird_code').title).toBe('Something went wrong')
  })
})

describe('google jobs note', () => {
  it('says how to turn it on, or how much is left', async () => {
    const { googleJobsNote } = await import('#/lib/discovery-view')
    expect(googleJobsNote({ available: false, used: 0, limit: 140 })).toMatch(
      /SERPAPI_API_KEY/,
    )
    expect(googleJobsNote({ available: true, used: 0, limit: 140 })).toContain(
      'finds company boards',
    )
    expect(googleJobsNote({ available: true, used: 30, limit: 140 })).toContain(
      '30 of 140 searches used this month, 110 left',
    )
    expect(sourceLabel('serpapi')).toBe('Google Jobs')
  })
})

describe('runNote', () => {
  const base = {
    id: 'r',
    trigger: 'manual' as const,
    status: 'done' as const,
    startedAt: '',
    finishedAt: '',
    fetched: 120,
    added: 3,
    filtered: 0,
    problems: [] as string[],
  }

  it('never shows a job site, a status or a key to the person', () => {
    const noisy = {
      ...base,
      problems: ['Google Jobs answered with status 400.', 'Jobicy needs a key'],
    }
    // Some sites worked: nothing to say.
    expect(runNote(noisy)).toBeNull()
    // Nothing could be read: one plain sentence, with no site name or number.
    const none = runNote({ ...noisy, fetched: 0, added: 0 })
    expect(none).toMatch(/could not reach the job sites/)
    expect(none).not.toMatch(/Google|Jobicy|\d{3}|status|key/i)
    expect(runNote({ ...base, fetched: 0 })).toBeNull()
    expect(runNote({ ...noisy, status: 'failed' })).toBeNull()
  })
})

describe('close titles', () => {
  it('switches one off and back on, whatever its case', () => {
    const off = setCloseTitle([], 'Backend Engineer', false)
    expect(off).toEqual(['Backend Engineer'])
    expect(looksFor(off, 'backend engineer')).toBe(false)
    expect(setCloseTitle(off, 'BACKEND ENGINEER', true)).toEqual([])
    expect(looksFor([], 'Backend Engineer')).toBe(true)
  })
})
