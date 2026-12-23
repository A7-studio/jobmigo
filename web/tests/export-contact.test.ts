import { describe, expect, it } from 'vitest'
import {
  CONTACT_MAX,
  contactLine,
  remember,
  remembered,
  shortLink,
  thinCv,
} from '#/lib/export-contact'
import type { ApplicationDetails } from '#/lib/extension-api'
import type { KitContent } from '#/lib/jobs-api'

const details: ApplicationDetails = {
  phone: '+254 700 000 000',
  city: 'Nairobi',
  country: 'Kenya',
  linkedinUrl: 'https://www.linkedin.com/in/grace-demo/',
  websiteUrl: 'https://grace.example.dev',
  githubUrl: null,
  authorizedToWork: null,
  needsSponsorship: null,
  willingToRelocate: null,
  noticePeriod: null,
  salaryExpectation: null,
  howHeard: null,
}

describe('contact line', () => {
  it('joins email, phone, place and short links', () => {
    expect(contactLine('grace@example.com', details)).toBe(
      'grace@example.com · +254 700 000 000 · Nairobi, Kenya · linkedin.com/in/grace-demo · grace.example.dev',
    )
  })

  it('is just the email without saved details', () => {
    expect(contactLine('grace@example.com', null)).toBe('grace@example.com')
  })

  it('leaves off parts that would pass the limit', () => {
    const long = { ...details, websiteUrl: `https://${'a'.repeat(150)}.dev` }
    const line = contactLine('grace@example.com', long)
    expect(Array.from(line).length).toBeLessThanOrEqual(CONTACT_MAX)
    expect(line).toContain('linkedin.com/in/grace-demo')
    expect(line).not.toContain('aaaa')
  })

  it('shortens links', () => {
    expect(shortLink('HTTPS://www.Site.dev//')).toBe('Site.dev')
    expect(shortLink(null)).toBe('')
  })
})

describe('remembered name and contact', () => {
  it('round-trips and ignores bad data', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    }
    expect(remembered(storage)).toEqual({})
    remember(storage, { name: 'Grace', contact: 'g@example.com' })
    expect(remembered(storage)).toEqual({
      name: 'Grace',
      contact: 'g@example.com',
    })
    store.set('jobmigo.export', '{not json')
    expect(remembered(storage)).toEqual({})
    store.set('jobmigo.export', '{"name": 3}')
    expect(remembered(storage)).toEqual({})
    expect(remembered(null)).toEqual({})
  })
})

describe('thin CV', () => {
  const block = (text: string) => ({
    text,
    sources: [],
    flags: [],
    numbers: [],
  })
  const cv = (summary: string, kinds: string[]): KitContent =>
    ({
      docType: 'cv',
      summary: block(summary),
      skills: [],
      entries: kinds.map((kind) => ({ heading: 'x', kind, bullets: [] })),
    }) as unknown as KitContent

  it('warns about a title-line summary and missing education', () => {
    expect(thinCv(cv('Web Engineer – React', ['experience']))).toHaveLength(2)
  })

  it('warns when a CV has no work experience, as an empty CV once did', () => {
    const notes = thinCv(
      cv('I build apps. I led a team of five.', ['education']),
    )
    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatch(/no work experience/)
  })

  it('is quiet for a full CV and for other documents', () => {
    expect(
      thinCv(
        cv('I build apps. I led a team of five.', ['experience', 'education']),
      ),
    ).toEqual([])
    expect(
      thinCv({ docType: 'letter', paragraphs: [] } as unknown as KitContent),
    ).toEqual([])
  })
})
