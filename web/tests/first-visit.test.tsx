import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CvFacts } from '#/components/first/check-cv'
import { writeCv } from '#/lib/cv-api'
import type { CvRow } from '#/lib/cv-view'
import {
  TYPED_FILE,
  checkWhere,
  homeFor,
  placeLabel,
  stepFor,
} from '#/lib/first-visit'
import type { Where } from '#/lib/first-visit'
import type { Profile } from '#/lib/profile-view'
import type { Track } from '#/lib/tracks-view'
import { handleTyped } from '#/server/cv/http'

const cv = (over: Partial<CvRow> = {}): CvRow => ({
  id: 'c',
  filename: 'cv.pdf',
  mime: 'pdf',
  sizeBytes: 9,
  parseStatus: 'parsed',
  parseError: null,
  createdAt: '2026-12-31T00:00:00Z',
  ...over,
})
const profile = (status: 'extracted' | 'confirmed'): Profile => ({
  id: 'p',
  cvId: 'c',
  version: 1,
  headline: 'Accountant',
  summary: null,
  experiences: [
    {
      id: 'e',
      status,
      company: 'food company',
      role: 'Accountant',
      start: '2018',
      end: null,
      isCurrent: true,
      bullets: ['Payroll for 40 people'],
    },
  ],
  skills: [{ id: 's', status, name: 'Payroll' }],
  achievements: [{ id: 'a', status, text: 'Clean audit', experienceId: null }],
  projects: [{ id: 'j', status, name: 'Stock count', description: null }],
  education: [
    {
      id: 'd',
      status,
      institution: 'KCA',
      qualification: 'CPA',
      start: null,
      end: null,
    },
  ],
})
const tracks = (...roles: string[]) =>
  [{ preferences: { targetRoles: roles } }] as unknown as Track[]

describe('the first visit', () => {
  it('lands on the question that is still open', () => {
    const kind = (...a: Parameters<typeof stepFor>) => stepFor(...a).kind
    expect(kind(null, undefined, undefined)).toBe('add')
    expect(kind(cv({ parseStatus: 'extracted' }), undefined, [])).toBe('read')
    expect(kind(cv({ parseStatus: 'parsing' }), undefined, [])).toBe('reading')
    expect(kind(cv(), undefined, [])).toBe('loading')
    expect(kind(cv(), profile('extracted'), [])).toBe('check')
    expect(kind(cv(), profile('confirmed'), tracks())).toBe('where')
    expect(kind(cv(), profile('confirmed'), tracks('Cook'))).toBe('done')
  })

  it('does not ask someone who typed their work for another file', () => {
    const failed = { parseStatus: 'failed', parseError: 'no_profile_found' }
    const step = stepFor(
      cv({ ...failed, filename: TYPED_FILE } as Partial<CvRow>),
      undefined,
      undefined,
    )
    expect(step.kind === 'failed' && step.copy.title).toBe(
      'We need a little more',
    )
  })

  it('shows every fact that a yes is about', () => {
    const page = renderToStaticMarkup(
      <CvFacts profile={profile('extracted')} />,
    )
    for (const fact of [
      'food company',
      'Payroll for 40 people',
      'Clean audit',
      'Stock count',
      'CPA',
    ])
      expect(page).toContain(fact)
  })

  const where = (over: Partial<Where>): Where => ({
    roles: 'Accountant',
    home: 'Nairobi, Kenya',
    places: ['near'],
    abroad: '',
    ...over,
  })

  it('turns places into what the search understands', () => {
    const change = (over: Partial<Where>) => {
      const checked = checkWhere(where(over))
      return checked.ok ? checked.change : checked.error
    }
    expect(
      change({ roles: ' Accountant,accountant , Payroll  officer' }),
    ).toEqual({
      targetRoles: ['Accountant', 'Payroll officer'],
      workModes: ['hybrid', 'onsite'],
      locations: ['Nairobi, Kenya'],
      eligibility: 'Based in Nairobi, Kenya.',
    })
    expect(change({ places: ['home'] })).toMatchObject({
      workModes: ['remote'],
      locations: ['Nairobi, Kenya'],
    })
    expect(
      change({ places: ['abroad', 'home'], abroad: 'Uganda, Rwanda' }),
    ).toMatchObject({
      workModes: ['remote', 'hybrid', 'onsite'],
      locations: ['Nairobi, Kenya', 'Uganda', 'Rwanda'],
    })
    // Only abroad: jobs at home are not what they asked for.
    expect(change({ places: ['abroad'], abroad: 'Uganda' })).toMatchObject({
      locations: ['Uganda'],
      eligibility: 'Based in Nairobi, Kenya.',
    })
    expect(change({ places: [] })).toBe('Pick at least one place.')
    expect(change({ places: ['abroad'] })).toBe('Say which other countries.')
    expect(change({ roles: ' , ' })).toBe('Say what kind of job you want.')
    expect(change({ home: ' ' })).toBe('Say where you live.')
  })

  it('guesses home only where it knows, and names the country', () => {
    expect(homeFor('Africa/Nairobi')).toBe('Nairobi, Kenya')
    expect(homeFor('Asia/Tokyo')).toBe('')
    expect(placeLabel('near', 'Nairobi, Kenya')).toBe('In Kenya')
    expect(placeLabel('near', '')).toBe('In my country')
  })

  it('sends typed words as the signed-in person', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json(cv()))
    await writeCv('Cook for 6 years', { fetchFn })
    expect(fetchFn.mock.calls[0][0]).toBe('/api/cv/typed')

    const engine = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json(cv(), { status: 201 }),
    )
    const response = await handleTyped(
      new Request('http://app.test/api/cv/typed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Cook for 6 years' }),
      }),
      {
        requireUser: async () => ({
          id: '3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44',
        }),
        fetchFn: engine,
        env: {
          ENGINE_URL: 'http://engine.test:8000',
          ENGINE_TOKEN: 'a-very-secret-engine-token-of-sufficient-length',
        },
      },
    )
    expect(response.status).toBe(201)
    expect(engine.mock.calls[0][0]).toBe(
      'http://engine.test:8000/internal/cv/typed',
    )
  })
})
