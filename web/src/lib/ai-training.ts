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

export const TIERS = ['A', 'B', 'C', 'D'] as const
export type Tier = (typeof TIERS)[number]

export const TIER_LABELS: Record<Tier, string> = {
  A: 'Tier A: in progress',
  B: 'Tier B: coding experts',
  C: 'Tier C: general AI data',
  D: 'Tier D: probably skip',
}

export const KENYA = ['yes', 'no', 'unknown'] as const
export type Kenya = (typeof KENYA)[number]

export const KENYA_LABELS: Record<Kenya, string> = {
  yes: 'Takes Kenya',
  no: 'Not in Kenya',
  unknown: 'Kenya not checked',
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
  tier: Tier | null
  kenya: Kenya
  lastContactOn: string | null
  assessmentDueOn: string | null
}

export type Entry = EntryInput & {
  id: string
  updatedAt: string
  /** When each stage was first reached; set by the server, never sent back. */
  firstReplyOn?: string | null
  assessedOn?: string | null
  passedOn?: string | null
  failedOn?: string | null
  workedOn?: string | null
}

export const isInterviewed = (entry: EntryInput) =>
  entry.interviewedOn !== null || entry.status === 'interviewed'

export const isOver = (entry: EntryInput) =>
  entry.status === 'assessment_failed' || entry.status === 'closed'

/** The earlier of the next-step day and the assessment deadline, or null. */
export function dueOn(entry: EntryInput): string | null {
  const days = [entry.nextStepOn, entry.assessmentDueOn].filter(
    (d): d is string => d !== null,
  )
  return days.length === 0 ? null : days.sort()[0]
}

/** Started but with no next step written down: easy to forget. */
export const needsNextStep = (entry: EntryInput) =>
  !isOver(entry) &&
  entry.status !== 'not_applied' &&
  entry.nextStep.trim() === '' &&
  dueOn(entry) === null

/** Late, due today, or missing a next step. */
export const needsAction = (entry: EntryInput, today: string) => {
  const due = dueOn(entry)
  return (
    needsNextStep(entry) || (!isOver(entry) && due !== null && due <= today)
  )
}

/** The board's columns, left to right. Failed and closed are kept apart. */
export const COLUMNS = [
  { key: 'to_apply', label: 'To apply', statuses: ['not_applied'] },
  { key: 'applied', label: 'Applied', statuses: ['applied'] },
  {
    key: 'assessment',
    label: 'Assessment',
    statuses: ['assessment_pending', 'assessment_passed'],
  },
  {
    key: 'interview',
    label: 'Interview',
    statuses: ['interview_invited', 'interviewed'],
  },
  { key: 'waiting', label: 'Waiting for work', statuses: ['waiting_for_work'] },
  { key: 'working', label: 'Working', statuses: ['working'] },
  {
    key: 'over',
    label: 'Failed or closed',
    statuses: ['assessment_failed', 'closed'],
  },
] as const satisfies readonly {
  key: string
  label: string
  statuses: readonly Status[]
}[]

export type Column = (typeof COLUMNS)[number]

export type Filters = {
  tier: Tier | 'none' | 'all'
  kenya: Kenya | 'all'
  needsAction: boolean
  query: string
}

export const NO_FILTERS: Filters = {
  tier: 'all',
  kenya: 'all',
  needsAction: false,
  query: '',
}

export function filterEntries(
  entries: readonly Entry[],
  filters: Filters,
  today: string,
): Entry[] {
  const query = filters.query.trim().toLowerCase()
  return entries.filter(
    (e) =>
      (filters.tier === 'all' ||
        (filters.tier === 'none'
          ? e.tier === null
          : e.tier === filters.tier)) &&
      (filters.kenya === 'all' || e.kenya === filters.kenya) &&
      (!filters.needsAction || needsAction(e, today)) &&
      (query === '' || `${e.platform} ${e.role}`.toLowerCase().includes(query)),
  )
}

const TIER_ORDER = (tier: Tier | null) =>
  tier === null ? TIERS.length : TIERS.indexOf(tier)

/** Dated steps first, soonest at the top, then by tier; failed and closed last. */
export function sortEntries(entries: readonly Entry[]): Entry[] {
  // ISO dates sort as text; "9999" puts the undated after the dated.
  const due = (e: Entry) => dueOn(e) ?? '9999'
  return [...entries].sort(
    (a, b) =>
      Number(isOver(a)) - Number(isOver(b)) ||
      due(a).localeCompare(due(b)) ||
      TIER_ORDER(a.tier) - TIER_ORDER(b.tier) ||
      b.updatedAt.localeCompare(a.updatedAt),
  )
}

/** The entries in one board column, in tracker order. */
export const inColumn = (entries: readonly Entry[], column: Column) =>
  sortEntries(
    entries.filter((e) =>
      (column.statuses as readonly Status[]).includes(e.status),
    ),
  )

/** A day `days` after `iso` (YYYY-MM-DD), as YYYY-MM-DD. */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Strip the fields the server does not take. */
export function inputOf(entry: Entry): EntryInput {
  const {
    id: _id,
    updatedAt: _updatedAt,
    firstReplyOn: _firstReplyOn,
    assessedOn: _assessedOn,
    passedOn: _passedOn,
    failedOn: _failedOn,
    workedOn: _workedOn,
    ...input
  } = entry
  return input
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
