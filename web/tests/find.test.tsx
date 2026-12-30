import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MatchAsk } from '#/components/discovery/match-ask'
import type { Match } from '#/lib/discovery-api'
import {
  cardReasons,
  factLabels,
  placeText,
  sortMatches,
} from '#/lib/discovery-view'
import {
  asLink,
  checkWant,
  wantOf,
  wantedPlaces,
  wantedRoles,
} from '#/lib/find'
import type { Preferences, Track } from '#/lib/tracks-view'

const m = (over: Partial<Match>): Match => ({
  id: 'x',
  trackId: 't',
  jobId: null,
  source: 'serpapi',
  company: 'Acme',
  title: 'Senior Frontend Engineer',
  location: 'Kenya',
  url: 'https://example.com/job',
  salary: null,
  postedAt: '2026-12-14T00:00:00Z',
  state: 'new',
  score: 80,
  reach: 0,
  reasons: [
    'In Kenya, where you are',
    'Title matches your target role “Frontend Engineer”',
    'Mentions your skills: React, TypeScript',
    'Title has your word: frontend',
  ],
  filterReason: null,
  foundAt: '2026-12-15T08:00:00Z',
  snippet: 'You are not getting rejected, you are getting filtered out.',
  facts: {
    workMode: 'remote',
    level: 'senior',
    jobType: 'full_time',
    place: 'kenya',
  },
  ...over,
})

const track = (
  over: Partial<Preferences> = {},
): Pick<Track, 'preferences'> => ({
  preferences: {
    targetRoles: ['Accountant'],
    salaryFloor: 100000,
    currency: 'KES',
    workModes: ['remote'],
    locations: ['Kenya'],
    eligibility: null,
    criteria: [],
    dealbreakers: [],
    doNotApply: [],
    ...over,
  },
})

describe('one box for words or a link', () => {
  it('knows a link, with or without its start', () => {
    expect(asLink(' https://jobs.example.com/a?b=1 ')).toBe(
      'https://jobs.example.com/a?b=1',
    )
    expect(asLink('www.example.com')).toBe('https://www.example.com')
    expect(asLink('example.co.ke/jobs/12')).toBe(
      'https://example.co.ke/jobs/12',
    )
  })

  it('takes everything else as words', () => {
    for (const words of [
      '',
      'accountant',
      'node.js',
      'node.js developer',
      'UI/UX designer',
      'CI/CD',
      'a.b/c d',
      'https://',
      'https://me:secret@example.com/x',
      'javascript:alert(1)',
    ]) {
      expect(asLink(words)).toBeNull()
    }
  })
})

describe('what is being shown', () => {
  it('names the kinds of job, without repeats', () => {
    expect(wantedRoles([track()])).toBe('Accountant')
    expect(
      wantedRoles([track(), track({ targetRoles: ['accountant', 'Auditor'] })]),
    ).toBe('Accountant and Auditor')
    expect(wantedRoles([track({ targetRoles: ['A', 'B', 'C'] })])).toBe(
      'A and 2 more',
    )
  })

  it('names the place, and how only when it narrows anything', () => {
    expect(wantedPlaces([track()], '')).toBe('Kenya, remote')
    expect(
      wantedPlaces(
        [track({ workModes: ['remote', 'hybrid', 'onsite'] })],
        'Kenya',
      ),
    ).toBe('Kenya')
    const open = track({ locations: [], workModes: [] })
    expect(wantedPlaces([open], 'Uganda')).toBe('Uganda')
    expect(wantedPlaces([open], '')).toBe('anywhere')
  })
})

describe('changing the jobs you want', () => {
  it('saves only what was asked, and counts a role still being typed', () => {
    const t = track()
    const want = { ...wantOf(t), place: 'Nairobi,  Kenya ,nairobi' }
    expect(checkWant(want, ' Tax  officer ', t)).toEqual({
      ok: true,
      change: {
        targetRoles: ['Accountant', 'Tax officer'],
        workModes: ['remote'],
        locations: ['Nairobi', 'Kenya'],
        eligibility: 'Based in Nairobi.',
      },
    })
  })

  it('never writes over what the person said about visas', () => {
    const t = track({ eligibility: 'I need a visa outside Kenya.' })
    const checked = checkWant({ ...wantOf(t), place: 'Uganda' }, '', t)
    expect(checked.ok && 'eligibility' in checked.change).toBe(false)
  })

  it('asks for at least one kind of job', () => {
    const t = track({ targetRoles: [] })
    expect(checkWant(wantOf(t), ' ', t).ok).toBe(false)
    expect(checkWant(wantOf(t), 'x'.repeat(81), t).ok).toBe(false)
  })
})

describe('one job', () => {
  it('keeps two reasons and drops the one the place already says', () => {
    expect(cardReasons(m({}))).toEqual([
      'Title matches your target role “Frontend Engineer”',
      'Mentions your skills: React, TypeScript',
    ])
  })

  it('says where an unclear job is in its own words', () => {
    expect(placeText(m({ reach: 3, location: 'Remote' }), 'Kenya')).toBe(
      'Remote',
    )
    expect(placeText(m({ reach: 3, location: null }))).toBe('Place not stated')
  })

  it('warns about the level and type only when it matters', () => {
    expect(factLabels(m({}))).toEqual([])
    expect(
      factLabels({
        facts: { ...m({}).facts, level: 'entry', jobType: 'contract' },
      }),
    ).toEqual(['Entry level', 'Contract'])
  })

  it('sorts nearest first, then best fit, then newest', () => {
    const list = [
      m({ id: 'far', reach: 1, score: 99 }),
      m({ id: 'old', score: 60, postedAt: '2026-12-01T00:00:00Z' }),
      m({ id: 'odd', score: 60, postedAt: 'not a date' }),
      m({ id: 'best', score: 90 }),
    ]
    expect(sortMatches(list).map((x) => x.id)).toEqual([
      'best',
      'odd',
      'old',
      'far',
    ])
  })

  const ask = (over: Partial<Match>, onNo: (() => void) | null = () => {}) =>
    renderToStaticMarkup(
      <MatchAsk
        match={m(over)}
        country="Kenya"
        busy={false}
        heading={null}
        onYes={() => {}}
        onNo={onNo}
      />,
    )

  it('asks one question, with the pay when it is known', () => {
    const html = ask({ salary: 'KES 300,000 a month' })
    for (const text of ['Want this job?', 'KES 300,000 a month', '>No<']) {
      expect(html).toContain(text)
    }
    expect(html.match(/In Kenya/g)).toHaveLength(1)
    expect(html).not.toContain('getting filtered out')
  })

  it('says why a job was hidden, and offers only to take it', () => {
    const html = ask({ state: 'filtered', filterReason: 'Pay too low' }, null)
    expect(html).toContain('Pay too low')
    expect(html).toContain('>Yes<')
    expect(html).not.toContain('>No<')
  })

  it('never links to an address that is not a web page', () => {
    expect(ask({ url: 'javascript:alert(1)' })).not.toContain('href')
  })
})
