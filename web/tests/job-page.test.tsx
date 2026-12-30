import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { PrepareBanner } from '#/components/jobs/prepare-banner'
import { bestTrack, readyLine } from '#/lib/fit-view'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: unknown; to: string }) => (
    <a href={to}>{children as never}</a>
  ),
}))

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
