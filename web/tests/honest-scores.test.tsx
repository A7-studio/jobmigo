import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { ScoreParts, ScoreRing } from '#/components/discovery/match-list'
import { PrepareBanner } from '#/components/jobs/prepare-banner'
import type { Match } from '#/lib/discovery-api'
import { fitWord, scoreParts } from '#/lib/discovery-view'
import { bestTrack, readyLine } from '#/lib/fit-view'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: unknown; to: string }) => (
    <a href={to}>{children as never}</a>
  ),
}))

const match = (over: Partial<Match> = {}): Match => ({
  id: 'x',
  trackId: 't',
  jobId: null,
  source: 'serpapi',
  company: 'Acme',
  title: 'Senior Full-stack Engineer',
  location: 'Nairobi, Kenya',
  url: 'https://example.com/job',
  salary: null,
  postedAt: null,
  state: 'new',
  score: 82,
  reach: 0,
  reasons: [],
  filterReason: null,
  foundAt: '2026-12-15T08:00:00Z',
  snippet: '',
  facts: { workMode: null, level: null, jobType: null, place: null },
  parts: { role: 40, skills: 20, place: 17, level: 5, fresh: 0 },
  ...over,
})

describe('the score says words, not a percentage', () => {
  it('shows the band word in the ring and the number only for checking', () => {
    const html = renderToStaticMarkup(<ScoreRing score={82} size="lg" />)
    expect(html).toContain('>Strong<')
    expect(html).toContain('82 of 100')
    expect(html).not.toContain('%')
    expect(html).not.toContain('percent')
    expect(fitWord(55)).toBe('Good')
    expect(fitWord(30)).toBe('Possible')
  })

  it('lists what the score is made of, each part against its ceiling', () => {
    const html = renderToStaticMarkup(<ScoreParts match={match()} />)
    for (const text of [
      'How the score is made',
      '82 of 100',
      'Role',
      '40 of 40',
      'Your skills',
      '20 of 25',
      'Where it is',
      '17 of 20',
      'Posted recently',
      '0 of 5',
    ]) {
      expect(html).toContain(text)
    }
  })

  it('shows no parts for a job scored before scores had them', () => {
    expect(scoreParts(match({ parts: {} }))).toEqual([])
    expect(
      renderToStaticMarkup(<ScoreParts match={match({ parts: {} })} />),
    ).toBe('')
  })
})

describe('one track for the job page', () => {
  const tracks = [
    {
      id: 'rn',
      name: 'React Native',
      preferences: { targetRoles: ['Full Stack Engineer', 'Mobile Engineer'] },
    },
    { id: 'fs', name: 'Full-stack', preferences: { targetRoles: [] } },
    { id: 'fl', name: 'Flutter', preferences: { targetRoles: [] } },
  ]

  it('prefers the track named for the job over one that only lists it as a role', () => {
    expect(bestTrack(tracks, 'Full Stack AI Engineer', null)).toBe('fs')
    expect(bestTrack(tracks, 'Senior Flutter Developer', null)).toBe('fl')
  })

  it('keeps the track chosen or prepared, and falls back to the first', () => {
    expect(bestTrack(tracks, 'Full Stack AI Engineer', 'fl')).toBe('fl')
    expect(bestTrack(tracks, 'Accountant', null)).toBe('rn')
    expect(bestTrack([], 'Accountant', null)).toBeNull()
  })

  it('says what getting the CV ready uses', () => {
    expect(readyLine({ fit: 12, cv: 5 })).toBe(
      'Uses 1 fit check and 1 CV. You have 12 and 5 left.',
    )
    expect(readyLine({ fit: null, cv: 5 })).toBeNull()
  })
})

describe('the CV button comes first on a job', () => {
  const banner = (upgrade: boolean) =>
    renderToStaticMarkup(
      <PrepareBanner
        preparation={null}
        idle
        startCode={null}
        onStart={() => {}}
        onAnyway={() => {}}
        onSkip={() => {}}
        skipping={false}
        busy={false}
        allowance="Uses 1 fit check and 1 CV. You have 12 and 5 left."
        upgrade={upgrade}
      />,
    )

  it('offers to get the CV and letter ready, with what it uses', () => {
    const html = banner(false)
    expect(html).toContain('Get my CV and letter ready')
    expect(html).toContain('You have 12 and 5 left.')
    expect(html).not.toContain('Upgrade')
  })

  it('leads to the passes when the allowance is used up', () => {
    const html = banner(true)
    expect(html).toContain('Upgrade to write this CV')
    expect(html).toContain('href="/billing"')
    expect(html).not.toContain('Get my CV and letter ready')
  })
})
