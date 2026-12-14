import { describe, expect, it } from 'vitest'
import type { Match } from '#/lib/discovery-api'
import {
  NO_FILTERS,
  fitBand,
  filterMatches,
  filtersActive,
  paginate,
  sortMatches,
  sourcesIn,
} from '#/lib/discovery-view'
import type { Filters } from '#/lib/discovery-view'

const NOW = new Date('2026-11-13T12:00:00Z')
const m = (over: Partial<Match>): Match => ({
  id: 'x',
  trackId: 't',
  jobId: null,
  source: 'remotive',
  company: 'Acme',
  title: 'Flutter Engineer',
  location: 'Kenya',
  url: 'https://example.com',
  salary: null,
  postedAt: '2026-11-12T00:00:00Z',
  state: 'new',
  score: 60,
  reach: 3,
  reasons: [],
  filterReason: null,
  foundAt: '2026-11-13T08:00:00Z',
  snippet: '',
  facts: { workMode: null, level: null, jobType: null, place: null },
  ...over,
})

describe('matches filter', () => {
  const list = [
    m({
      id: 'a',
      title: 'Senior Flutter Engineer',
      score: 85,
      company: 'Pay Co',
    }),
    m({
      id: 'b',
      title: 'Node.js Developer',
      score: 55,
      source: 'himalayas',
      location: 'Germany',
      postedAt: '2026-11-01T00:00:00Z',
    }),
    m({
      id: 'c',
      title: 'Designer',
      score: 35,
      reasons: ['Mentions your skills: Figma'],
    }),
  ]

  it('puts a score into the same three bands the cards use', () => {
    expect([
      fitBand(85),
      fitBand(70),
      fitBand(55),
      fitBand(50),
      fitBand(35),
    ]).toEqual(['strong', 'strong', 'good', 'good', 'possible'])
  })

  it('searches every typed word across title, company, place and reasons', () => {
    const ids = (q: string) =>
      filterMatches(list, { ...NO_FILTERS, query: q }, NOW).map((x) => x.id)
    expect(ids('flutter')).toEqual(['a'])
    expect(ids('pay flutter')).toEqual(['a'])
    expect(ids('germany')).toEqual(['b'])
    expect(ids('figma')).toEqual(['c'])
    expect(ids('flutter germany')).toEqual([])
    expect(ids('   ')).toEqual(['a', 'b', 'c'])
  })

  it('filters by fit, source and how recently it was posted', () => {
    const ids = (over: Partial<typeof NO_FILTERS>) =>
      filterMatches(list, { ...NO_FILTERS, ...over }, NOW).map((x) => x.id)
    expect(ids({ fit: 'strong' })).toEqual(['a'])
    expect(ids({ fit: 'possible' })).toEqual(['c'])
    expect(ids({ source: 'himalayas' })).toEqual(['b'])
    expect(ids({ days: 3 })).toEqual(['a', 'c'])
    expect(ids({ days: 7 })).toEqual(['a', 'c'])
    expect(ids({ fit: 'good', days: 3 })).toEqual([])
  })

  it('sorts the best first or the newest first, without changing the list', () => {
    const copy = [...list]
    expect(sortMatches(list, 'best').map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(sortMatches(list, 'newest').map((x) => x.id)).toEqual([
      'a',
      'c',
      'b',
    ])
    expect(list).toEqual(copy)
  })

  it('treats a date it cannot read as the day it was found', () => {
    const odd = [
      m({ id: 'z', postedAt: 'not a date', foundAt: '2026-11-13T08:00:00Z' }),
    ]
    expect(filterMatches(odd, { ...NO_FILTERS, days: 3 }, NOW)).toHaveLength(1)
    expect(sortMatches(odd, 'newest')).toHaveLength(1)
  })

  it('lists the sources present, and says when filters narrow the list', () => {
    expect(sourcesIn(list)).toEqual(['himalayas', 'remotive'])
    expect(filtersActive(NO_FILTERS)).toBe(false)
    expect(filtersActive({ ...NO_FILTERS, sort: 'newest' })).toBe(false)
    expect(filtersActive({ ...NO_FILTERS, query: 'x' })).toBe(true)
    expect(filtersActive({ ...NO_FILTERS, days: 7 })).toBe(true)
  })

  it('cuts a list into pages and never goes past the ends', () => {
    const items = Array.from({ length: 30 }, (_, i) => i + 1)
    const one = paginate(items, 1, 12)
    expect([one.from, one.to, one.pages, one.total]).toEqual([1, 12, 3, 30])
    const last = paginate(items, 3, 12)
    expect([last.from, last.to, last.items.length]).toEqual([25, 30, 6])
    expect(paginate(items, 99, 12).page).toBe(3)
    expect(paginate(items, -4, 12).page).toBe(1)
    expect(paginate([], 1, 12)).toMatchObject({
      from: 0,
      to: 0,
      pages: 1,
      total: 0,
    })
  })

  it('filters on the facts a posting states, never on a guess', () => {
    const facts = (over: Partial<Match['facts']>): Match['facts'] => ({
      workMode: null,
      level: null,
      jobType: null,
      place: null,
      ...over,
    })
    const jobs = [
      m({ id: 'k', facts: facts({ place: 'kenya', workMode: 'hybrid' }) }),
      m({
        id: 'r',
        salary: 'KES 200,000',
        facts: facts({
          place: 'worldwide',
          workMode: 'remote',
          level: 'senior',
        }),
      }),
      m({ id: 'u' }),
    ]
    const ids = (f: Partial<Filters>) =>
      filterMatches(jobs, { ...NO_FILTERS, ...f }).map((j) => j.id)
    expect(ids({ place: 'kenya' })).toEqual(['k'])
    expect(ids({ workMode: 'remote' })).toEqual(['r'])
    expect(ids({ level: 'senior' })).toEqual(['r'])
    expect(ids({ paid: true })).toEqual(['r'])
    // The job that states nothing is left out of any fact filter, and kept otherwise.
    expect(ids({})).toEqual(['k', 'r', 'u'])
    expect(filtersActive({ ...NO_FILTERS, level: 'mid' })).toBe(true)
  })
})
