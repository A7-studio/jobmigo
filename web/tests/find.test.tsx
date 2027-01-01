import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MatchAsk } from '#/components/discovery/match-ask'
import type { Match } from '#/lib/discovery-api'
import { cardReasons, placeText, sortMatches } from '#/lib/discovery-view'
import {
  asLink,
  checkWant,
  wantOf,
  wantedPlaces,
  wantedRoles,
} from '#/lib/find'
import { aboutJob, jobFacts, payText, plain, topReason } from '#/lib/job-card'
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
    expect(html).toContain('getting filtered out')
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

describe('what a card says', () => {
  it('reads broken text the way a person would', () => {
    expect(plain('hims &#038; hers')).toBe('hims & hers')
    expect(plain('It\u00e2\u0080\u0099s &ldquo;ours&rdquo;')).toBe(
      'It’s “ours”',
    )
    // Cut short, so it cannot be put right.
    expect(plain('growth\u00e2\u0080')).toBe('growth')
    // Real accents stay.
    expect(plain('Café à Genève, São Paulo')).toBe('Café à Genève, São Paulo')
  })

  it('takes the repeated title and the industry off the description', () => {
    const job = {
      title: 'Accountant',
      source: 'myjobmag',
      snippet: 'Accountant\nNGO / Non-Profit\nWe run clinics in 32 countries.',
    }
    expect(aboutJob(job)).toEqual({
      industry: 'NGO / Non-Profit',
      text: 'We run clinics in 32 countries.',
    })
    // Only a description the server cut short is marked as cut.
    const long = 'We build tools '.repeat(40)
    expect(aboutJob({ ...job, snippet: long }).text).toMatch(/We build…$/)
    expect(aboutJob({ ...job, snippet: 'We build' }).text).toBe('We build')
    expect(aboutJob({ ...job, snippet: '' }).text).toBe('')
  })

  it('reads labels as facts when a site sends no description', () => {
    const job = m({
      source: 'jobgether',
      reach: 1,
      snippet: 'Accountant\nFull time\nSenior (5-10 years)\nFull Remote',
    })
    expect(aboutJob(job).text).toBe('')
    expect(jobFacts(job, 'Kenya').at(-1)?.text).toBe('Senior, 5-10 years')
  })

  it('leads with your skills, and never repeats the place', () => {
    expect(topReason(m({}))).toBe('Mentions your skills: React, TypeScript')
    expect(
      topReason({ reasons: ['Remote, open to people in Kenya'] }),
    ).toBeUndefined()
  })

  it('shows pay with its thousands marked, and changes no amount', () => {
    expect(payText('13440-23040 USD')).toBe('13,440-23,040 USD')
    expect(payText('KES 300,000 a month')).toBe('KES 300,000 a month')
    expect(payText('23-35 USD hourly')).toBe('23-35 USD hourly')
  })

  it('lists only the facts the posting states', () => {
    const none = { workMode: null, level: null, jobType: null, place: null }
    expect(jobFacts(m({ facts: none }), 'Kenya')).toEqual([
      { icon: 'pin', text: 'In Kenya' },
    ])
    expect(
      jobFacts(m({ location: 'Nairobi, Kenya' }), 'Kenya').map((f) => f.text),
    ).toEqual(['Nairobi, Kenya', 'Remote', 'Full-time', 'Senior'])
    // The place already says remote.
    expect(jobFacts(m({ reach: 1 }), 'Kenya').map((f) => f.text)).toEqual([
      'Remote, open to Kenya',
      'Full-time',
      'Senior',
    ])
  })
})
