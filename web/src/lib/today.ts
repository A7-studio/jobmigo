/** Today: a short list of decisions, one card at a time. Fixed rules, no model call. */

import type { Match } from './discovery-api'
import { NO_FILTERS, sortMatches } from './discovery-view'
import type { Job, TrackingChange } from './jobs-api'
import type { PreparationItem } from './prepare-api'
import {
  FOLLOW_UP_DAYS,
  daysUntil,
  followUpNote,
  stillWaiting,
} from './tracking-view'

/** New matches put to the person in a day. The rest wait under Find jobs. */
export const MATCHES_A_DAY = 3

export type TodayCard =
  | { kind: 'sent'; key: string; job: Job }
  | { kind: 'news'; key: string; jobs: Job[] }
  | { kind: 'ready'; key: string; job: Job; prepared: PreparationItem }
  | { kind: 'decide'; key: string; job: Job; prepared: PreparationItem }
  | { kind: 'stuck'; key: string; job: Job; prepared: PreparationItem }
  | { kind: 'match'; key: string; match: Match }

const DAY = 86_400_000
const notSent = (job: Job) =>
  job.status !== 'dismissed' &&
  (job.stage === 'saved' || job.stage === 'preparing')

/** Jobs due within this many days are asked about together, so news is asked once a week. */
const NEWS_TOGETHER_DAYS = 3
/** With no answer for this long, saying "no news" closes the job. */
export const SILENT_DAYS = 30

const daysSince = (iso: string | null, today: Date) =>
  iso === null ? 0 : (today.getTime() - new Date(iso).getTime()) / DAY

/** Days until this job should be asked about, or null when there is nothing to ask. */
function newsIn(job: Job, today: Date): number | null {
  if (job.status === 'dismissed') return null
  if (job.outcome === 'rejected' || job.outcome === 'offer') return null
  if (job.followUpOn !== null) {
    return followUpNote(job, today) === null
      ? null
      : daysUntil(job.followUpOn, today)
  }
  // Applied with no day set and no news: ask after a week, or it is forgotten.
  if (
    job.stage !== 'applied' ||
    job.outcome !== null ||
    job.repliedAt ||
    job.appliedAt === null
  ) {
    return null
  }
  return Math.ceil(FOLLOW_UP_DAYS - daysSince(job.appliedAt, today))
}

/** The jobs to ask about at once: those due, and those due in the next few days. */
export function newsJobs(jobs: readonly Job[], today: Date): Job[] {
  const soon = jobs
    .map((job) => ({ job, days: newsIn(job, today) }))
    .filter(
      (x): x is { job: Job; days: number } =>
        x.days !== null && x.days <= NEWS_TOGETHER_DAYS,
    )
    .sort((a, b) => a.days - b.days)
  return soon.some((x) => x.days <= 0) ? soon.map((x) => x.job) : []
}

/** What "no news" saves: ask again in a week, or close a job nobody answered. */
export const noNews = (job: Job, today: Date = new Date()): TrackingChange =>
  job.stage === 'applied' &&
  job.outcome === null &&
  daysSince(job.appliedAt, today) >= SILENT_DAYS
    ? { stage: 'closed', outcome: 'no_response', followUpOn: null }
    : stillWaiting(today)

/**
 * The cards still open, most pressing first: an application that was opened and may have
 * been sent, CVs that are ready, news to ask for, choices, work that stopped, then new
 * jobs. `decided` counts the matches answered today, so the list has an end.
 */
export function todayCards(
  input: {
    jobs: readonly Job[]
    preparations: readonly PreparationItem[]
    matches: readonly Match[]
    decided: number
    /** Jobs whose posting was opened with Apply and not yet answered. */
    opened: readonly string[]
  },
  today: Date = new Date(),
): TodayCard[] {
  const byId = new Map(input.jobs.map((job) => [job.id, job]))
  const waiting = new Set(input.opened)
  const sent = input.opened.flatMap((id): TodayCard[] => {
    const job = byId.get(id)
    return job && notSent(job) ? [{ kind: 'sent', key: `sent:${id}`, job }] : []
  })
  const news = newsJobs(input.jobs, today)
  const prepared = (
    kind: 'ready' | 'decide' | 'stuck',
    statuses: readonly PreparationItem['status'][],
  ) =>
    input.preparations
      .filter((p) => statuses.includes(p.status) && !waiting.has(p.jobId))
      // Nothing left to fix comes first: it can be finished now.
      .sort(
        (a, b) => a.toFix - b.toFix || b.updatedAt.localeCompare(a.updatedAt),
      )
      .flatMap((p): TodayCard[] => {
        const job = byId.get(p.jobId)
        return job && notSent(job)
          ? [{ kind, key: `${kind}:${job.id}`, job, prepared: p }]
          : []
      })
  const matches = sortMatches(input.matches, NO_FILTERS.sort)
    .slice(0, Math.max(0, MATCHES_A_DAY - input.decided))
    .map((match): TodayCard => ({
      kind: 'match',
      key: `match:${match.id}`,
      match,
    }))
  return [
    ...sent,
    ...prepared('ready', ['ready']),
    ...(news.length > 0
      ? [{ kind: 'news', key: 'news', jobs: news } as const]
      : []),
    ...prepared('decide', ['needs_decision']),
    ...prepared('stuck', ['failed', 'needs_profile']),
    ...matches,
  ]
}

/** "2 lines need you", or null when there is nothing to fix. */
export const fixLine = (n: number): string | null =>
  n > 0 ? `${n} ${n === 1 ? 'line needs' : 'lines need'} you` : null

/**
 * The order to show: the job picked under My jobs first, and put-off cards last, in the
 * order they were put off.
 */
export const arrange = (
  cards: readonly TodayCard[],
  later: readonly string[],
  first?: string,
): TodayCard[] => {
  const place = (card: TodayCard) => {
    const putOff = later.indexOf(card.key)
    if (putOff >= 0) return putOff + 1
    return first !== undefined && 'job' in card && card.job.id === first
      ? -1
      : 0
  }
  return [...cards].sort((a, b) => place(a) - place(b))
}

const KEY = 'jobmigo.today'
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** How many new matches were answered today, on this browser. */
export function decidedToday(
  storage: Pick<Storage, 'getItem'> | null,
  today: Date = new Date(),
): number {
  try {
    const value = JSON.parse(storage?.getItem(KEY) ?? 'null') as {
      day?: unknown
      n?: unknown
    } | null
    return value?.day === dayKey(today) && typeof value.n === 'number'
      ? value.n
      : 0
  } catch {
    return 0
  }
}

export function keepDecided(
  storage: Pick<Storage, 'setItem'> | null,
  n: number,
  today: Date = new Date(),
): void {
  try {
    storage?.setItem(KEY, JSON.stringify({ day: dayKey(today), n }))
  } catch {
    // Private mode: the count lasts as long as the page does.
  }
}

const LISTS = { opened: 'jobmigo.opened', asked: 'jobmigo.asked' } as const
type ListName = keyof typeof LISTS

/**
 * A short list kept on this browser, newest first. `opened`: jobs opened with Apply and
 * not yet answered. `asked`: questions that are asked only once.
 */
export function keptList(
  storage: Pick<Storage, 'getItem'> | null,
  name: ListName,
): string[] {
  try {
    const value: unknown = JSON.parse(storage?.getItem(LISTS[name]) ?? '[]')
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string')
      : []
  } catch {
    return []
  }
}

export function keepList(
  storage: Pick<Storage, 'setItem'> | null,
  name: ListName,
  ids: readonly string[],
): void {
  try {
    storage?.setItem(LISTS[name], JSON.stringify(ids.slice(0, 200)))
  } catch {
    // Private mode: it lasts as long as the page does.
  }
}
