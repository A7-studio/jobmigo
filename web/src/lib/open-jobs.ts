/** Public job pages: the shapes the engine returns, and what the pages build from them. */

import { pageUrl } from './seo'

export type OpenGroup = {
  slug: string
  title: string
  blurb: string
  count: number
}

export type OpenJobCard = {
  key: string
  slug: string
  title: string
  company: string
  location: string | null
  remote: boolean
  salary: string | null
  postedAt: string | null
  summary: string
}

export type OpenJob = OpenJobCard & {
  url: string
  description: string[]
  firstSeenAt: string
  lastSeenAt: string
  closedAt: string | null
  groups: OpenGroup[]
  similar: OpenJobCard[]
}

export type OpenJobList = {
  total: number
  page: number
  perPage: number
  group: OpenGroup | null
  jobs: OpenJobCard[]
}

export type CatalogueSitemap = {
  groups: string[]
  jobs: { slug: string; lastSeenAt: string }[]
}

/** A job's key is the last part of its address: `senior-engineer-acme-0123456789ab`. */
export function keyOfSlug(slug: string): string | null {
  const found = /-([0-9a-f]{12})$/.exec(slug) ?? /^([0-9a-f]{12})$/.exec(slug)
  return found ? found[1] : null
}

export const jobPath = (slug: string) => `/job/${slug}`
export const groupPath = (slug: string) => `/open-jobs/${slug}`

/** Where the job is, in a few words: "Remote", "Nairobi, Kenya", "Remote · Kenya". */
export function placeOf(job: Pick<OpenJobCard, 'location' | 'remote'>): string {
  const where = (job.location ?? '').trim()
  if (!job.remote) return where || 'Place not given'
  if (!where || /^(remote|anywhere|worldwide)$/i.test(where)) return 'Remote'
  return /remote/i.test(where) ? where : `Remote · ${where}`
}

/** "Posted 3 days ago", from the posting date or, without one, when it was found. */
export function postedLabel(
  postedAt: string | null,
  now: Date = new Date(),
): string {
  if (!postedAt) return ''
  const days = Math.floor(
    (now.getTime() - new Date(postedAt).getTime()) / 86_400_000,
  )
  if (Number.isNaN(days)) return ''
  if (days <= 0) return 'Posted today'
  if (days === 1) return 'Posted yesterday'
  if (days < 30) return `Posted ${days} days ago`
  const months = Math.floor(days / 30)
  return `Posted ${months} ${months === 1 ? 'month' : 'months'} ago`
}

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** JSON for a script tag: no `<` can close the tag early. */
const scriptJson = (value: unknown) =>
  JSON.stringify(value).replace(/</g, '\\u003c')

/**
 * Google's job markup for one open job. A closed job gets none, so it leaves Google's
 * job search. Only facts the posting gave are included.
 */
export function jobPostingJsonLd(
  job: OpenJob,
  publicUrl: string | undefined,
): string | null {
  if (job.closedAt) return null
  const where = (job.location ?? '').trim()
  const named = where && !/^(remote|anywhere|worldwide)$/i.test(where)
  return scriptJson({
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description: job.description.map((p) => `<p>${escapeHtml(p)}</p>`).join(''),
    datePosted: (job.postedAt ?? job.firstSeenAt).slice(0, 10),
    url: pageUrl(publicUrl, jobPath(job.slug)),
    directApply: false,
    identifier: {
      '@type': 'PropertyValue',
      name: job.company,
      value: job.key,
    },
    hiringOrganization: { '@type': 'Organization', name: job.company },
    ...(job.remote ? { jobLocationType: 'TELECOMMUTE' } : {}),
    ...(named
      ? {
          jobLocation: {
            '@type': 'Place',
            address: {
              '@type': 'PostalAddress',
              addressLocality: where,
              ...(/kenya/i.test(where) ? { addressCountry: 'KE' } : {}),
            },
          },
        }
      : {}),
  })
}

/** The sitemap lines for the catalogue: each group and each open job. */
export function catalogueUrls(
  publicUrl: string | undefined,
  map: CatalogueSitemap,
): { loc: string; lastmod?: string }[] {
  return [
    ...map.groups.map((g) => ({ loc: pageUrl(publicUrl, groupPath(g)) })),
    ...map.jobs.map((j) => ({
      loc: pageUrl(publicUrl, jobPath(j.slug)),
      lastmod: j.lastSeenAt.slice(0, 10),
    })),
  ]
}
