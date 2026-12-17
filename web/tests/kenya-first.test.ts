import { describe, expect, it } from 'vitest'
import { browsePath } from '#/lib/discovery-api'
import type { Match } from '#/lib/discovery-api'
import {
  NO_FILTERS,
  factLabels,
  reachLabel,
  siteSearches,
  sortMatches,
  topPicks,
} from '#/lib/discovery-view'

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

describe('Kenya first', () => {
  const far = m({
    id: 'far',
    reach: 1,
    score: 95,
    postedAt: '2026-11-13T00:00:00Z',
  })
  const nbo = m({
    id: 'nbo',
    reach: 0,
    score: 40,
    postedAt: '2026-11-02T00:00:00Z',
  })
  const nbo2 = m({
    id: 'nbo2',
    reach: 0,
    score: 40,
    postedAt: '2026-11-10T00:00:00Z',
  })

  it('is the default order: nearest first, then best fit, then newest', () => {
    expect(NO_FILTERS.sort).toBe('foryou')
    expect(sortMatches([far, nbo, nbo2], 'foryou').map((x) => x.id)).toEqual([
      'nbo2',
      'nbo',
      'far',
    ])
    const strong = m({
      id: 'strong',
      reach: 0,
      score: 80,
      postedAt: '2026-10-01T00:00:00Z',
    })
    expect(sortMatches([nbo2, strong], 'foryou').map((x) => x.id)).toEqual([
      'strong',
      'nbo2',
    ])
  })

  it('keeps best fit and newest as other orders', () => {
    expect(sortMatches([nbo, far], 'best')[0]?.id).toBe('far')
    expect(sortMatches([nbo, far], 'newest')[0]?.id).toBe('far')
  })

  it('picks only strong fits near or open to you, newest first, at most six', () => {
    const many = Array.from({ length: 9 }, (_, i) =>
      m({
        id: `s${i}`,
        reach: 0,
        score: 80,
        postedAt: `2026-11-0${i + 1}T00:00:00Z`,
      }),
    )
    const picks = topPicks([
      far,
      nbo,
      m({ id: 'abroad', reach: 3, score: 99 }),
      ...many,
    ])
    expect(picks).toHaveLength(6)
    expect(picks[0]?.id).toBe('far')
    expect(picks.some((p) => p.id === 'nbo' || p.id === 'abroad')).toBe(false)
  })

  it('says how near a job is, and nothing when that is unclear', () => {
    expect(reachLabel(0)).toBe('Near you')
    expect(reachLabel(0, 'Kenya')).toBe('In Kenya')
    expect(reachLabel(1, 'Kenya')).toBe('Remote, open to Kenya')
    expect(reachLabel(2, 'Kenya')).toBe('Abroad')
    expect(reachLabel(3, 'Kenya')).toBeNull()
    expect(factLabels(nbo, 'Kenya')[0]).toBe('In Kenya')
  })

  it('builds site searches from typed words only', () => {
    const links = siteSearches('flutter dev')
    expect(links.map((l) => l.label)).toEqual([
      'LinkedIn',
      'Fuzu',
      'OpenedCareer',
      'BrighterMonday',
      'MyJobMag',
    ])
    expect(links[0]?.href).toContain('keywords=flutter%20dev')
    expect(siteSearches('').every((l) => l.href.startsWith('https://'))).toBe(
      true,
    )
    expect(siteSearches('a&b=c')[0]?.href).toContain('a%26b%3Dc')
  })

  it('writes the browse address with only the filters that are set', () => {
    expect(browsePath({ reach: 0, days: 0, q: '', sort: 'foryou' })).toBe(
      '/api/discovery/browse?reach=0&sort=foryou',
    )
    expect(browsePath({})).toBe('/api/discovery/browse')
    expect(browsePath({ others: false })).toBe('/api/discovery/browse')
    expect(browsePath({ others: true })).toBe(
      '/api/discovery/browse?others=true',
    )
  })
})
