import { describe, expect, it, vi } from 'vitest'
import {
  catalogueUrls,
  jobPostingJsonLd,
  keyOfSlug,
  placeOf,
  postedLabel,
} from '#/lib/open-jobs'
import type { OpenJob } from '#/lib/open-jobs'
import { sitemapXml } from '#/lib/seo'
import { readCatalogue } from '#/server/engine/client'
import { DomainError, EngineUnavailableError } from '#/server/errors'

const JOB_ID = '0123456789ab'
const ENV = {
  ENGINE_URL: 'http://engine.test:8000',
  ENGINE_TOKEN: 'x'.repeat(40),
}

const job = (over: Partial<OpenJob> = {}): OpenJob => ({
  key: JOB_ID,
  slug: `flutter-engineer-acme-${JOB_ID}`,
  title: 'Flutter Engineer',
  company: 'Acme',
  location: 'Nairobi, Kenya',
  remote: false,
  salary: null,
  postedAt: '2026-12-20T00:00:00Z',
  summary: 'Build apps.',
  url: 'https://boards.greenhouse.io/acme/jobs/1',
  description: ['Build apps.', '• Flutter </script><b>'],
  firstSeenAt: '2026-12-21T00:00:00Z',
  lastSeenAt: '2026-12-23T00:00:00Z',
  closedAt: null,
  groups: [],
  similar: [],
  ...over,
})

describe('open job helpers', () => {
  it('reads the key from the end of an address', () => {
    expect(keyOfSlug(`senior-engineer-acme-${JOB_ID}`)).toBe(JOB_ID)
    expect(keyOfSlug(JOB_ID)).toBe(JOB_ID)
    expect(keyOfSlug('senior-engineer')).toBeNull()
    expect(keyOfSlug(`x-${JOB_ID.toUpperCase()}`)).toBeNull()
  })

  it('says where a job is in a few words', () => {
    expect(placeOf({ location: 'Remote', remote: true })).toBe('Remote')
    expect(placeOf({ location: 'Kenya', remote: true })).toBe('Remote · Kenya')
    expect(placeOf({ location: 'Remote - EMEA', remote: true })).toBe(
      'Remote - EMEA',
    )
    expect(placeOf({ location: 'Nairobi', remote: false })).toBe('Nairobi')
    expect(placeOf({ location: null, remote: false })).toBe('Place not given')
  })

  it('says when a job was posted', () => {
    const now = new Date('2026-12-24T12:00:00Z')
    expect(postedLabel('2026-12-24T01:00:00Z', now)).toBe('Posted today')
    expect(postedLabel('2026-12-23T01:00:00Z', now)).toBe('Posted yesterday')
    expect(postedLabel('2026-12-14T00:00:00Z', now)).toBe('Posted 10 days ago')
    expect(postedLabel('2026-10-01T00:00:00Z', now)).toBe('Posted 2 months ago')
    expect(postedLabel(null, now)).toBe('')
  })
})

describe('job markup', () => {
  it('describes an open job for Google, with nothing that closes the script', () => {
    const text = jobPostingJsonLd(job(), 'https://usejobmigo.com')
    expect(text).not.toBeNull()
    expect(text).not.toContain('<')
    const data = JSON.parse(text ?? '{}') as Record<string, unknown>
    expect(data['@type']).toBe('JobPosting')
    expect(data.datePosted).toBe('2026-12-20')
    expect(data.url).toBe(
      `https://usejobmigo.com/job/flutter-engineer-acme-${JOB_ID}`,
    )
    expect(data.description).toBe(
      '<p>Build apps.</p><p>• Flutter &lt;/script&gt;&lt;b&gt;</p>',
    )
    expect(data.jobLocation).toEqual({
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Nairobi, Kenya',
        addressCountry: 'KE',
      },
    })
    expect(data).not.toHaveProperty('jobLocationType')
  })

  it('marks remote jobs and gives a closed job no markup', () => {
    const remote = JSON.parse(
      jobPostingJsonLd(job({ remote: true, location: 'Remote' }), '') ?? '{}',
    ) as Record<string, unknown>
    expect(remote.jobLocationType).toBe('TELECOMMUTE')
    expect(remote).not.toHaveProperty('jobLocation')
    expect(
      jobPostingJsonLd(job({ closedAt: '2026-12-23T00:00:00Z' }), ''),
    ).toBeNull()
  })
})

describe('sitemap', () => {
  it('lists the job list, each group and each open job', () => {
    const urls = catalogueUrls('https://usejobmigo.com', {
      groups: ['remote-design-jobs'],
      jobs: [{ slug: `a-${JOB_ID}`, lastSeenAt: '2026-12-23T05:00:00Z' }],
    })
    const xml = sitemapXml('https://usejobmigo.com', urls)
    expect(xml).toContain('<loc>https://usejobmigo.com/open-jobs</loc>')
    expect(xml).toContain(
      '<loc>https://usejobmigo.com/open-jobs/remote-design-jobs</loc>',
    )
    expect(xml).toContain(
      `<loc>https://usejobmigo.com/job/a-${JOB_ID}</loc><lastmod>2026-12-23</lastmod>`,
    )
    expect(xml.match(/\/open-jobs<\/loc>/g)).toHaveLength(1)
  })
})

describe('readCatalogue', () => {
  it('sends the token and no user id, and only reads catalogue paths', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }))
    await readCatalogue('/catalogue/groups', { env: ENV, fetchFn })
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://engine.test:8000/catalogue/groups')
    const headers = init.headers as Record<string, string>
    expect(headers.authorization).toBe(`Bearer ${'x'.repeat(40)}`)
    expect(headers).not.toHaveProperty('x-user-id')
    expect(init.method).toBe('GET')
    await expect(
      readCatalogue('/internal/whoami', { env: ENV, fetchFn }),
    ).rejects.toThrow('only reads /catalogue/')
    await expect(
      readCatalogue('/catalogue/%2e%2e/internal/x', { env: ENV, fetchFn }),
    ).rejects.toThrow('only reads /catalogue/')
  })

  it('turns a 404 into not found and anything else into unavailable', async () => {
    const missing = vi
      .fn()
      .mockResolvedValue(new Response('{}', { status: 404 }))
    await expect(
      readCatalogue(`/catalogue/jobs/${JOB_ID}`, {
        env: ENV,
        fetchFn: missing,
      }),
    ).rejects.toBeInstanceOf(DomainError)
    const broken = vi
      .fn()
      .mockResolvedValue(new Response('no', { status: 500 }))
    await expect(
      readCatalogue('/catalogue/groups', { env: ENV, fetchFn: broken }),
    ).rejects.toBeInstanceOf(EngineUnavailableError)
  })
})
