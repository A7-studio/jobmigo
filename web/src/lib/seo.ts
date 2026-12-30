/** Search and sharing tags for public pages, plus robots.txt and the sitemap. */

export const SITE_NAME = 'Jobmigo'
export const THEME_COLOR = '#FAF8F5'

export const DEFAULT_DESCRIPTION =
  'Jobmigo finds jobs that match your experience in Kenya, across Africa and remote, shows honestly how well you fit, and writes a CV and cover letter for each job from facts you confirmed.'

/** Pages that search engines should list. Everything else is private or a one-off. */
export const PUBLIC_PATHS = [
  '/',
  '/pricing',
  '/open-jobs',
  '/try',
  '/sign-up',
  '/privacy',
  '/terms',
  '/refunds',
] as const

/** Signed-in and one-off pages; also marked noindex on the page itself. */
const PRIVATE_PATHS = [
  '/api/',
  '/today',
  '/find',
  '/me',
  '/jobs',
  '/profile',
  '/settings',
  '/support',
  '/billing',
  '/onboarding',
  '/dashboard',
  '/admin',
  '/email/',
  '/waitlist/',
  '/sign-in',
]

export const NOINDEX = { name: 'robots', content: 'noindex, nofollow' }

type Meta = Record<string, string>
type Link = Record<string, string>

const base = (publicUrl: string | undefined) =>
  (publicUrl ?? '').replace(/\/$/, '')

/** The full address of a page, such as `https://usejobmigo.com/pricing`. */
export function pageUrl(publicUrl: string | undefined, path: string): string {
  const root = base(publicUrl)
  if (path === '/') return root || '/'
  return `${root}${path}`
}

/**
 * Title, description, canonical link and the Open Graph and Twitter tags for one
 * public page. Without a public URL (local development) the links stay relative.
 */
export function pageHead(page: {
  title: string
  description: string
  path: string
  publicUrl?: string
}): { meta: Meta[]; links: Link[] } {
  const url = pageUrl(page.publicUrl, page.path)
  const image = `${base(page.publicUrl)}/og.png`
  return {
    meta: [
      { title: page.title },
      { name: 'description', content: page.description },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: SITE_NAME },
      { property: 'og:locale', content: 'en_KE' },
      { property: 'og:title', content: page.title },
      { property: 'og:description', content: page.description },
      { property: 'og:url', content: url },
      { property: 'og:image', content: image },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: 'Jobmigo: find jobs you fit' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: page.title },
      { name: 'twitter:description', content: page.description },
      { name: 'twitter:image', content: image },
    ],
    links: [{ rel: 'canonical', href: url }],
  }
}

/** Structured data for the homepage: what Jobmigo is, who runs it and its price. */
export function homeJsonLd(publicUrl: string | undefined): string {
  const url = pageUrl(publicUrl, '/')
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: SITE_NAME,
        url,
        logo: `${base(publicUrl)}/icon-512.png`,
      },
      {
        '@type': 'WebApplication',
        name: SITE_NAME,
        url,
        description: DEFAULT_DESCRIPTION,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
    ],
  }).replace(/</g, '\\u003c')
}

export function robotsTxt(publicUrl: string | undefined): string {
  const lines = [
    'User-agent: *',
    'Allow: /',
    ...PRIVATE_PATHS.map((p) => `Disallow: ${p}`),
  ]
  const root = base(publicUrl)
  if (root) lines.push('', `Sitemap: ${root}/sitemap.xml`)
  return `${lines.join('\n')}\n`
}

const escapeXml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

export function sitemapXml(
  publicUrl: string | undefined,
  extra: { loc: string; lastmod?: string }[] = [],
): string {
  const urls = PUBLIC_PATHS.map(
    (p) =>
      `  <url><loc>${escapeXml(pageUrl(publicUrl, p))}</loc>${
        p === '/' ? '<priority>1.0</priority>' : ''
      }</url>`,
  )
  // Pages made from data, such as job pages.
  for (const page of extra) {
    urls.push(
      `  <url><loc>${escapeXml(page.loc)}</loc>${
        page.lastmod ? `<lastmod>${escapeXml(page.lastmod)}</lastmod>` : ''
      }</url>`,
    )
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

/** The site's public URL on the server, without a trailing slash. */
export const serverPublicUrl = () =>
  base(process.env.PUBLIC_URL ?? process.env.BETTER_AUTH_URL ?? '')
