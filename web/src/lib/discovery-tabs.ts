/** The tabs of the Today page's job lists, and what each says when it is empty. */

import type { BrowseQuery } from './discovery-api'
import type { Filters } from './discovery-view'

export type View = 'foryou' | 'all' | 'kept' | 'hidden'

export const VIEWS: { value: View; label: string }[] = [
  { value: 'foryou', label: 'For you' },
  { value: 'all', label: 'All jobs' },
  { value: 'kept', label: 'Interested' },
  { value: 'hidden', label: 'Hidden' },
]

/**
 * What to say when a tab has nothing to show, and where to go instead. With a search
 * or filters set it names the tabs that do have results; without, it says why the tab
 * is empty and what to do.
 */
export function emptyState(
  view: View,
  counts: Record<View, number | undefined>,
  filtered: boolean,
  query: string,
): { title: string; body: string; jump: View[] } {
  const elsewhere = VIEWS.map((v) => v.value).filter(
    (v) => v !== view && (counts[v] ?? 0) > 0,
  )
  if (filtered) {
    return {
      title: query
        ? `No jobs in ${viewLabel(view)} match “${query}”`
        : `No jobs in ${viewLabel(view)} match these filters`,
      body:
        elsewhere.length > 0
          ? 'Other lists have some:'
          : 'Try fewer words or clear the filters. You can also search the job sites below.',
      jump: elsewhere,
    }
  }
  switch (view) {
    case 'foryou':
      return (counts.all ?? 0) > 0
        ? {
            title: 'You are all caught up',
            body: 'There is nothing new to decide on. More jobs that fit your roles are in All jobs.',
            jump: ['all'],
          }
        : {
            title: 'No jobs yet',
            body: 'Press Search now. If nothing comes back, check what you are looking for and that your profile has confirmed skills.',
            jump: [],
          }
    case 'all':
      return {
        title: 'Nothing to browse yet',
        body: 'Jobs that fit your roles appear here after a search.',
        jump: [],
      }
    case 'kept':
      return {
        title: 'No jobs here yet',
        body: 'Press “I’m interested” on a job and it lands here, with a CV and cover letter made for it.',
        jump: elsewhere.filter((v) => v === 'foryou' || v === 'all'),
      }
    case 'hidden':
      return {
        title: 'Nothing hidden',
        body: 'Jobs you skip, and jobs your rules rule out, land here with the reason. You can put any of them back.',
        jump: [],
      }
  }
}

export const viewLabel = (v: View): string =>
  VIEWS.find((o) => o.value === v)?.label ?? v

/** The page's filters as the server's browse request for All jobs. */
export function browseQuery(
  f: Filters,
  page: number,
  others: boolean,
): BrowseQuery {
  return {
    q: f.query.trim() || undefined,
    fit: f.fit === 'any' ? undefined : f.fit,
    source: f.source === 'any' ? undefined : f.source,
    days: f.days || undefined,
    workMode: f.workMode === 'any' ? undefined : f.workMode,
    level: f.level === 'any' ? undefined : f.level,
    jobType: f.jobType === 'any' ? undefined : f.jobType,
    place: f.place === 'any' ? undefined : f.place,
    paid: f.paid || undefined,
    sort: f.sort === 'best' ? 'fit' : f.sort,
    others: others || undefined,
    page,
    size: 24,
  }
}
