import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MatchCard } from '#/components/discovery/match-card'
import {
  MatchDetail,
  MatchList,
  MatchRow,
  MatchRowsLoading,
} from '#/components/discovery/match-list'
import type { Match } from '#/lib/discovery-api'
import {
  cardReasons,
  factLabels,
  initial,
  listKey,
  nextSelection,
  placeText,
  ringGroups,
} from '#/lib/discovery-view'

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
const decide = async () => {}

describe('card content', () => {
  it('names the place once, by its ring', () => {
    expect(factLabels(m({}), 'Kenya')).toEqual(['In Kenya'])
    const open = m({ reach: 1, facts: { ...m({}).facts, place: 'worldwide' } })
    expect(factLabels(open, 'Kenya')).toEqual(['Remote, open to Kenya'])
  })

  it('shows the level only as a warning or a lead, and the type only when not full time', () => {
    const entry = m({
      facts: { ...m({}).facts, level: 'entry', jobType: 'contract' },
    })
    expect(factLabels(entry, 'Kenya')).toEqual([
      'In Kenya',
      'Entry level',
      'Contract',
    ])
  })

  it('keeps two reasons and drops the one the place label already says', () => {
    expect(cardReasons(m({}))).toEqual([
      'Title matches your target role “Frontend Engineer”',
      'Mentions your skills: React, TypeScript',
    ])
  })

  it('says where an unclear job is in its own words', () => {
    expect(placeText(m({ reach: 3, location: 'Remote' }), 'Kenya')).toBe(
      'Remote',
    )
    expect(placeText(m({ reach: 3, location: null }), 'Kenya')).toBe(
      'Place not stated',
    )
    expect(initial('  hireLane')).toBe('H')
  })

  it('leaves the snippet, the source and the repeated place off the card', () => {
    const html = renderToStaticMarkup(
      <MatchCard match={m({})} busy={false} decide={decide} country="Kenya" />,
    )
    expect(html).not.toContain('getting filtered out')
    // The link's name for screen readers may say where it goes; the card does not.
    expect(html.replace(/aria-label="[^"]*"/g, '')).not.toContain('Google Jobs')
    expect(html).not.toContain('where you are')
    expect(html.match(/In Kenya/g)).toHaveLength(1)
  })
})

describe('rings', () => {
  it('groups nearest first and leaves empty rings out', () => {
    const groups = ringGroups(
      [
        m({ id: 'u', reach: 3 }),
        m({ id: 'o', reach: 1 }),
        m({ id: 'h', reach: 0 }),
      ],
      'Kenya',
    )
    expect(groups.map((g) => g.label)).toEqual([
      'In Kenya',
      'Remote, open to Kenya',
      'Place not stated',
    ])
  })

  it('lists abroad last, only when it is there', () => {
    const groups = ringGroups(
      [m({ id: 'a', reach: 2 }), m({ id: 'h' })],
      'Kenya',
    )
    expect(groups.map((g) => g.key)).toEqual(['here', 'abroad'])
  })
})

describe('choosing quickly', () => {
  it('selects the next job after one leaves, or the last when it was last', () => {
    expect(nextSelection(['a', 'b', 'c'], 'b')).toBe('c')
    expect(nextSelection(['a', 'b', 'c'], 'c')).toBe('b')
    expect(nextSelection(['a'], 'a')).toBeNull()
  })

  it('reads the keys, never while typing or with a modifier', () => {
    const key = (k: string, tagName = 'BODY', mod = false) =>
      listKey({
        key: k,
        altKey: false,
        ctrlKey: mod,
        metaKey: false,
        target: { tagName } as unknown as EventTarget,
      })
    expect(key('j')).toBe('down')
    expect(key('k')).toBe('up')
    expect(key('y')).toBe('keep')
    expect(key('n')).toBe('skip')
    expect(key('o')).toBe('open')
    expect(key('?')).toBe('help')
    expect(key('n', 'INPUT')).toBeNull()
    expect(key('y', 'TEXTAREA')).toBeNull()
    expect(key('j', 'BODY', true)).toBeNull()
  })
})

describe('rows and drawer', () => {
  const list = () =>
    renderToStaticMarkup(
      <MatchList
        matches={[
          m({ id: 'o', reach: 1, title: 'Remote Frontend Engineer' }),
          m({ id: 'h', reach: 0, title: 'Nairobi Frontend Engineer' }),
        ]}
        busy={false}
        decide={decide}
        grouped
        country="Kenya"
      />,
    )

  it('shows ring headings, nearest first, with no drawer until a row is opened', () => {
    const html = list()
    expect(html.indexOf('In Kenya')).toBeLessThan(
      html.indexOf('Remote, open to Kenya'),
    )
    expect(html.indexOf('Nairobi Frontend Engineer')).toBeLessThan(
      html.indexOf('Remote Frontend Engineer'),
    )
    expect(html).not.toContain('role="dialog"')
    expect(html).not.toContain('getting filtered out')
  })

  it('gives each row its facts, the top reason and the fit in words', () => {
    const html = renderToStaticMarkup(
      <ul>
        <MatchRow
          match={m({ salary: 'KES 300,000 a month' })}
          selected={false}
          busy={false}
          decide={decide}
          onSelect={() => {}}
          country="Kenya"
        />
      </ul>,
    )
    for (const text of [
      'In Kenya',
      'Remote',
      'Full-time',
      'Senior',
      'KES 300,000 a month',
      'Title matches your target role',
      'Strong match',
    ]) {
      expect(html).toContain(text)
    }
    expect(html).not.toContain('Mentions your skills')
  })

  it('marks an entry-level row', () => {
    const html = renderToStaticMarkup(
      <ul>
        <MatchRow
          match={m({ facts: { ...m({}).facts, level: 'entry' }, score: 45 })}
          selected={false}
          busy={false}
          decide={decide}
          onSelect={() => {}}
          country="Kenya"
        />
      </ul>,
    )
    expect(html).toContain('Entry level')
    expect(html).toContain('45')
  })

  it('shows the whole job in the drawer, with a way back', () => {
    const html = renderToStaticMarkup(
      <MatchDetail
        match={m({})}
        busy={false}
        decide={decide}
        country="Kenya"
        onClose={() => {}}
      />,
    )
    expect(html).toContain('Back to the list')
    expect(html).toContain('getting filtered out')
    expect(html).toContain('Found on')
    expect(html).toContain('Mentions your skills')
  })

  it('opens with Enter and closes with Escape, but leaves Enter on a button alone', () => {
    const key = (k: string, tagName = 'BODY') =>
      listKey({
        key: k,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        target: { tagName } as unknown as EventTarget,
      })
    expect(key('Enter')).toBe('detail')
    expect(key('Escape')).toBe('close')
    expect(key('Enter', 'BUTTON')).toBeNull()
  })
})

describe('scrolling and loading', () => {
  it('scrolls the rows in their own box on wider screens', () => {
    const html = renderToStaticMarkup(
      <MatchList
        matches={[m({})]}
        busy={false}
        decide={decide}
        grouped={false}
        height="calc(100dvh - 120px - 2rem)"
        footer={<button type="button">Show 40 more</button>}
      />,
    )
    expect(html).toContain('--list-h:calc(100dvh - 120px - 2rem)')
    expect(html).toContain('md:overflow-y-auto')
    expect(html).toContain('Show 40 more')
  })

  it('shows shimmering rows while the list loads', () => {
    const html = renderToStaticMarkup(<MatchRowsLoading rows={3} />)
    expect(html).toContain('role="status"')
    expect(html).toContain('Loading jobs for you')
    expect(html.match(/shimmer size-14/g)).toHaveLength(3)
  })
})
