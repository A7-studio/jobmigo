/** What the AI training tracker holds, and how its list is filtered and ordered. */
export const STATUSES = [
  'not_applied',
  'applied',
  'assessment_pending',
  'assessment_passed',
  'assessment_failed',
  'interview_invited',
  'interviewed',
  'waiting_for_work',
  'working',
  'closed',
] as const

export type Status = (typeof STATUSES)[number]

export const STATUS_LABELS: Record<Status, string> = {
  not_applied: 'Not applied',
  applied: 'Applied',
  assessment_pending: 'Assessment pending',
  assessment_passed: 'Assessment passed',
  assessment_failed: 'Assessment failed',
  interview_invited: 'Interview invited',
  interviewed: 'Interviewed',
  waiting_for_work: 'Waiting for work',
  working: 'Working',
  closed: 'Closed',
}

export type EntryInput = {
  platform: string
  role: string
  status: Status
  url: string
  pay: string
  nextStep: string
  nextStepOn: string | null
  appliedOn: string | null
  interviewedOn: string | null
  notes: string
}

export type Entry = EntryInput & { id: string; updatedAt: string }

export const FILTERS = ['all', 'interviewed', 'not_interviewed'] as const
export type Filter = (typeof FILTERS)[number]

export const FILTER_LABELS: Record<Filter, string> = {
  all: 'All',
  interviewed: 'Interviewed',
  not_interviewed: 'Not interviewed',
}

export const isInterviewed = (entry: EntryInput) =>
  entry.interviewedOn !== null || entry.status === 'interviewed'

export const isOver = (entry: EntryInput) =>
  entry.status === 'assessment_failed' || entry.status === 'closed'

export function filterEntries(entries: Entry[], filter: Filter): Entry[] {
  if (filter === 'all') return entries
  const wanted = filter === 'interviewed'
  return entries.filter((e) => isInterviewed(e) === wanted)
}

/** Dated next steps first, soonest at the top; failed and closed entries last. */
export function sortEntries(entries: Entry[]): Entry[] {
  // ISO dates sort as text; "9999" puts the undated after the dated.
  const due = (e: Entry) => e.nextStepOn ?? '9999'
  return [...entries].sort(
    (a, b) =>
      Number(isOver(a)) - Number(isOver(b)) ||
      due(a).localeCompare(due(b)) ||
      b.updatedAt.localeCompare(a.updatedAt),
  )
}

/** Where to look for new roles. The person opens these; nothing is fetched. */
export const PLATFORM_LINKS = [
  { name: 'micro1', url: 'https://www.micro1.ai/experts/opportunities' },
  { name: 'Sovrano AI', url: 'https://app.sovrano.ai/' },
  { name: 'Turing', url: 'https://www.turing.com/jobs' },
  { name: 'G2i', url: 'https://www.g2i.co/' },
  { name: 'AfterQuery', url: 'https://www.afterquery.com/' },
  { name: 'Deccan AI', url: 'https://www.deccan.ai/' },
] as const
