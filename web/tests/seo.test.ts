import { describe, expect, it } from 'vitest'
import {
  PUBLIC_PATHS,
  homeJsonLd,
  pageHead,
  pageUrl,
  robotsTxt,
  sitemapXml,
} from '#/lib/seo'

const SITE = 'https://usejobmigo.com/'

describe('pageUrl', () => {
  it('joins the public URL and the path without a double slash', () => {
    expect(pageUrl(SITE, '/')).toBe('https://usejobmigo.com')
    expect(pageUrl(SITE, '/pricing')).toBe('https://usejobmigo.com/pricing')
  })

  it('stays relative without a public URL', () => {
    expect(pageUrl('', '/')).toBe('/')
    expect(pageUrl(undefined, '/try')).toBe('/try')
  })
})

describe('pageHead', () => {
  const head = pageHead({
    title: 'Pricing | Jobmigo',
    description: 'Passes, not subscriptions.',
    path: '/pricing',
    publicUrl: SITE,
  })
  const content = (key: string) =>
    head.meta.find((m) => m.name === key || m.property === key)?.content

  it('sets the title, description, canonical and sharing tags', () => {
    expect(head.meta[0]).toEqual({ title: 'Pricing | Jobmigo' })
    expect(content('description')).toBe('Passes, not subscriptions.')
    expect(head.links).toEqual([
      { rel: 'canonical', href: 'https://usejobmigo.com/pricing' },
    ])
    expect(content('og:url')).toBe('https://usejobmigo.com/pricing')
    expect(content('og:image')).toBe('https://usejobmigo.com/og.png')
    expect(content('twitter:card')).toBe('summary_large_image')
  })
})

describe('robotsTxt', () => {
  it('allows public pages, blocks private ones and names the sitemap', () => {
    const text = robotsTxt(SITE)
    expect(text).toContain('Allow: /\n')
    expect(text).toContain('Disallow: /api/')
    expect(text).toContain('Disallow: /today')
    expect(text).toContain('Disallow: /admin')
    expect(text).toContain('Sitemap: https://usejobmigo.com/sitemap.xml')
  })

  it('leaves out the sitemap line without a public URL', () => {
    expect(robotsTxt('')).not.toContain('Sitemap:')
  })

  it('never blocks a page that is in the sitemap', () => {
    const blocked = robotsTxt(SITE)
      .split('\n')
      .filter((l) => l.startsWith('Disallow: '))
      .map((l) => l.slice('Disallow: '.length))
    for (const path of PUBLIC_PATHS) {
      expect(blocked.some((b) => path.startsWith(b))).toBe(false)
    }
  })
})

describe('sitemapXml', () => {
  it('lists every public page with its full address', () => {
    const xml = sitemapXml(SITE)
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    for (const path of PUBLIC_PATHS) {
      expect(xml).toContain(`<loc>${pageUrl(SITE, path)}</loc>`)
    }
    expect(xml).not.toContain('/today')
  })
})

describe('homeJsonLd', () => {
  it('is valid JSON describing the organisation and the web app', () => {
    const data = JSON.parse(homeJsonLd(SITE))
    const types = data['@graph'].map((n: { '@type': string }) => n['@type'])
    expect(types).toEqual(['Organization', 'WebApplication'])
    expect(data['@graph'][0].logo).toBe('https://usejobmigo.com/icon-512.png')
  })

  it('cannot close the script tag it is placed in', () => {
    expect(homeJsonLd('https://x.test/</script>')).not.toContain('</script>')
  })
})
