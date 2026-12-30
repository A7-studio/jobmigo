/** Today: a short list of decisions, one card at a time. Fixed rules, no model call. */

import type { Match } from './discovery-api'
import { NO_FILTERS, sortMatches } from './discovery-view'
import type { Job } from './jobs-api'
import type { PreparationItem } from './prepare-api'
import { followUpNote } from './tracking-view'

/** New matches put to the person in a day. The rest wait under Find jobs. */
export const MATCHES_A_DAY = 3

export type TodayCard =
  | { kind: 'followUp'; key: string; job: Job; note: string }
  | { kind: 'ready'; key: string; job: Job; prepared: PreparationItem }
  | { kind: 'decide'; key: string; job: Job; prepared: PreparationItem }
  | { kind: 'match'; key: string; match: Match }

const notSent = (job: Job) =>
  job.status !== 'dismissed' &&
  (job.stage === 'saved' || job.stage === 'preparing')

/**
 * The cards still open, most pressing first: people to get back to, then work that is
 * ready, then questions, then new jobs. `decided` counts the matches already answered
 * today, so the list has an end.
 */
export function todayCards(
  input: {
    jobs: readonly Job[]
    preparations: readonly PreparationItem[]
    matches: readonly Match[]
    decided: number
  },
  today: Date = new Date(),
): TodayCard[] {
  const byId = new Map(input.jobs.map((job) => [job.id, job]))
  const followUps = input.jobs
    .filter((job) => job.status !== 'dismissed')
    .flatMap((job) => {
      const note = followUpNote(job, today)
      return note?.due ? [{ job, note: note.text }] : []
    })
    .sort((a, b) =>
      (a.job.followUpOn ?? '').localeCompare(b.job.followUpOn ?? ''),
    )
    .map(({ job, note }): TodayCard => ({
      kind: 'followUp',
      key: `follow:${job.id}`,
      job,
      note,
    }))
  const prepared = (status: 'ready' | 'needs_decision') =>
    input.preparations
      .filter((p) => p.status === status)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .flatMap((p): TodayCard[] => {
        const job = byId.get(p.jobId)
        if (!job || !notSent(job)) return []
        return [
          {
            kind: status === 'ready' ? 'ready' : 'decide',
            key: `${status}:${job.id}`,
            job,
            prepared: p,
          },
        ]
      })
  const matches = sortMatches(input.matches, NO_FILTERS.sort)
    .slice(0, Math.max(0, MATCHES_A_DAY - input.decided))
    .map((match): TodayCard => ({
      kind: 'match',
      key: `match:${match.id}`,
      match,
    }))
  return [
    ...followUps,
    ...prepared('ready'),
    ...prepared('needs_decision'),
    ...matches,
  ]
}

export const needsYouLine = (n: number): string =>
  n === 0
    ? 'Nothing needs you today.'
    : `${n} ${n === 1 ? 'thing needs' : 'things need'} you today.`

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
