/** Which open jobs the homepage shows. */

import type { OpenGroup, OpenJobCard, OpenJobList } from './open-jobs'

export type HomeJobs = { list: OpenJobList; groups: OpenGroup[] }

const SHOWN = 6

/** A few jobs, one from each company first, so one busy company does not fill the page. */
export function mixed(
  jobs: readonly OpenJobCard[],
  count = SHOWN,
): OpenJobCard[] {
  const seen = new Set<string>()
  const first: OpenJobCard[] = []
  const rest: OpenJobCard[] = []
  for (const job of jobs) {
    const company = job.company.trim().toLowerCase()
    ;(seen.has(company) ? rest : first).push(job)
    seen.add(company)
  }
  return [...first, ...rest].slice(0, count)
}

/** Short names, all kinds of work before the software ones. */
const KINDS: readonly { slug: string; label: string }[] = [
  { slug: 'jobs-in-kenya', label: 'In Kenya' },
  { slug: 'remote-customer-support-jobs', label: 'Customer support' },
  { slug: 'remote-sales-jobs', label: 'Sales' },
  { slug: 'remote-marketing-jobs', label: 'Marketing' },
  { slug: 'remote-design-jobs', label: 'Design' },
  { slug: 'remote-data-jobs', label: 'Data' },
  { slug: 'remote-full-stack-developer-jobs', label: 'Software' },
]

/** The kinds that have open jobs today. */
export const kindsOf = (groups: readonly OpenGroup[]) =>
  KINDS.filter((k) => groups.some((g) => g.slug === k.slug && g.count > 0))

/** What a promise gives, or null when it fails or takes too long. */
export function orNull<T>(work: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms)
    work.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        clearTimeout(timer)
        resolve(null)
      },
    )
  })
}
