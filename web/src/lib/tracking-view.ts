/** Pure rules for tracking a job: stage words, outcome words and follow-up dates. */

import type { Job, Outcome, Priority, Stage, TrackingChange } from './jobs-api'

export const STAGES: readonly Stage[] = [
  'saved',
  'preparing',
  'applied',
  'interviewing',
  'offer',
  'closed',
]
export const OUTCOMES: readonly Outcome[] = [
  'no_response',
  'rejected',
  'interview',
  'offer',
  'not_now',
  'referred',
]

const STAGE_LABELS: Record<Stage, string> = {
  saved: 'Saved',
  preparing: 'Preparing',
  applied: 'Applied',
  interviewing: 'Interviewing',
  offer: 'Offer',
  closed: 'Closed',
}
const OUTCOME_LABELS: Record<Outcome, string> = {
  no_response: 'No response',
  rejected: 'Rejected',
  interview: 'Got an interview',
  offer: 'Got an offer',
  not_now: 'Not hiring now',
  referred: 'Sent me to someone else',
}

export const PRIORITIES: readonly Priority[] = [1, 2, 3]
const PRIORITY_LABELS: Record<Priority, string> = {
  1: 'Top pick',
  2: 'Good fit',
  3: 'Long shot',
}
const PRIORITY_EFFORT: Record<Priority, string> = {
  1: 'Research the founder or hiring manager, send a short personal video and a work sample made for them.',
  2: 'Send a targeted message and your best existing work sample.',
  3: 'Usually skip it. Apply only if it takes minutes.',
}
export const priorityLabel = (priority: Priority): string =>
  PRIORITY_LABELS[priority]
export const priorityEffort = (priority: Priority): string =>
  PRIORITY_EFFORT[priority]

export const stageLabel = (stage: Stage): string => STAGE_LABELS[stage]
export const outcomeLabel = (outcome: Outcome): string =>
  OUTCOME_LABELS[outcome]

/** How many jobs sit in each stage. */
export function countByStage(jobs: readonly Job[]): Record<Stage, number> {
  const counts = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<
    Stage,
    number
  >
  for (const job of jobs) counts[job.stage] += 1
  return counts
}

const DAY = 24 * 60 * 60 * 1000

/** A YYYY-MM-DD day as a local date at midnight, or null when it is not a real day. */
function dayOf(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return null
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return date.getFullYear() === Number(m[1]) &&
    date.getMonth() === Number(m[2]) - 1 &&
    date.getDate() === Number(m[3])
    ? date
    : null
}

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** Whole days from `today` to the follow-up day: negative when it has passed. */
export function daysUntil(followUpOn: string, today: Date): number | null {
  const day = dayOf(followUpOn)
  if (!day) return null
  return Math.round((day.getTime() - startOfDay(today).getTime()) / DAY)
}

export type FollowUp = { text: string; due: boolean }

/** Follow-ups after the first message: two, then a final one. */
export const FOLLOW_UP_STEPS = 3

/** The name of the message that is due, once the sequence has begun, or null. */
function stepName(followUpsSent: number | undefined): string | null {
  if (!followUpsSent || followUpsSent < 1) return null
  const step = followUpsSent + 1
  if (step > FOLLOW_UP_STEPS) return null
  return step === FOLLOW_UP_STEPS
    ? 'Final message'
    : `Follow-up ${step} of ${FOLLOW_UP_STEPS}`
}

/**
 * What to say about a follow-up day. Once a job is closed, or has an offer, there is
 * nothing left to follow up, so nothing is said. Nor while the stage is still Applied
 * and they have replied: that day was set to chase an answer.
 */
export function followUpNote(
  job: Pick<Job, 'followUpOn' | 'stage'> & {
    repliedAt?: string | null
    outcome?: Outcome | null
    followUpsSent?: number
  },
  today: Date = new Date(),
): FollowUp | null {
  if (!job.followUpOn || job.stage === 'closed' || job.stage === 'offer') {
    return null
  }
  // A check-back day after "not hiring now" is still to be kept, answer or not.
  if (job.stage === 'applied' && job.repliedAt && job.outcome !== 'not_now') {
    return null
  }
  const days = daysUntil(job.followUpOn, today)
  if (days === null) return null
  const name = stepName(job.followUpsSent)
  if (name !== null) {
    if (days < 0) {
      return {
        text: `${name} was due ${-days} ${days === -1 ? 'day' : 'days'} ago`,
        due: true,
      }
    }
    if (days === 0) return { text: `${name} due today`, due: true }
    if (days === 1) return { text: `${name} due tomorrow`, due: false }
    return { text: `${name} due in ${days} days`, due: false }
  }
  if (days < 0) {
    return {
      text: `Follow-up was due ${-days} ${days === -1 ? 'day' : 'days'} ago`,
      due: true,
    }
  }
  if (days === 0) return { text: 'Follow up today', due: true }
  if (days === 1) return { text: 'Follow up tomorrow', due: false }
  return { text: `Follow up in ${days} days`, due: false }
}

/** "Applied today", "Applied yesterday", "Applied 3 days ago". */
export function appliedNote(
  appliedAt: string | null,
  today: Date = new Date(),
): string | null {
  if (!appliedAt) return null
  const then = new Date(appliedAt)
  if (Number.isNaN(then.getTime())) return null
  const days = Math.round(
    (startOfDay(today).getTime() - startOfDay(then).getTime()) / DAY,
  )
  if (days <= 0) return 'Applied today'
  if (days === 1) return 'Applied yesterday'
  return `Applied ${days} days ago`
}

/** Calm wording for a tracking error code; never shows a code. */
export function trackingCopy(code: string): { title: string; body: string } {
  switch (code) {
    case 'validation_failed':
      return {
        title: 'That was not accepted',
        body: 'Check the date and the notes (up to 4,000 characters). Nothing was changed.',
      }
    case 'not_found':
      return {
        title: 'That job is no longer there',
        body: 'It may have been removed in another tab. Reload the page.',
      }
    case 'network':
      return {
        title: 'We could not reach Jobmigo',
        body: 'Check your connection and try again. Nothing changed.',
      }
    default:
      return {
        title: 'Something went wrong',
        body: 'Try again in a moment. Nothing changed.',
      }
  }
}

export const MAX_NOTES = 4000

export const FOLLOW_UP_DAYS = 7

/** A calendar day as YYYY-MM-DD, in the person's own time, `days` from `from`. */
export function dayFrom(from: Date, days: number): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * What to save when the person moves a job to a stage. Applying also sets a follow-up
 * for a week later, unless they already picked a day, so nobody has to remember.
 */
export function stageChange(
  stage: Stage,
  job: Pick<Job, 'followUpOn'>,
  today: Date = new Date(),
): TrackingChange {
  if (stage === 'applied' && job.followUpOn === null) {
    return { stage, followUpOn: dayFrom(today, FOLLOW_UP_DAYS) }
  }
  return { stage }
}

/** The quick answers to "any news?", each as the change it saves. */
export const NEWS = {
  interview: { stage: 'interviewing', outcome: 'interview' },
  offer: { stage: 'offer', outcome: 'offer' },
  rejected: { stage: 'closed', outcome: 'rejected' },
} as const satisfies Record<string, TrackingChange>

/** The days to wait before checking back with a company that is not hiring now. */
export const CHECK_BACK_DAYS = 30

/** What to save for "not hiring now": the outcome and a day to check back. */
export const notHiring = (today: Date = new Date()): TrackingChange => ({
  outcome: 'not_now',
  followUpOn: dayFrom(today, CHECK_BACK_DAYS),
})

/** "Still waiting": look again in a week. */
export const stillWaiting = (today: Date = new Date()): TrackingChange => ({
  followUpOn: dayFrom(today, FOLLOW_UP_DAYS),
})

/** What the week looked like, in one line, or null when nothing happened. */
export function weekSummary(
  jobs: readonly Job[],
  today: Date = new Date(),
): string | null {
  const since = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - 6,
  ).getTime()
  const applied = jobs.filter(
    (j) => j.appliedAt !== null && new Date(j.appliedAt).getTime() >= since,
  ).length
  const interviews = jobs.filter((j) => j.stage === 'interviewing').length
  const parts: string[] = []
  if (applied > 0) {
    parts.push(
      `${applied} ${applied === 1 ? 'application' : 'applications'} sent`,
    )
  }
  if (interviews > 0) {
    parts.push(
      `${interviews} ${interviews === 1 ? 'interview' : 'interviews'} going`,
    )
  }
  return parts.length === 0 ? null : `This week: ${parts.join(', ')}.`
}

/** "3 applied · 1 replied (33%) · 1 interview", or null before any application. */
export function replyCounts(
  jobs: readonly Pick<Job, 'appliedAt' | 'repliedAt' | 'outcome' | 'stage'>[],
): string | null {
  const applied = jobs.filter((job) => job.appliedAt !== null)
  if (applied.length === 0) return null
  const replied = applied.filter((job) => job.repliedAt !== null).length
  const interviews = applied.filter(
    (job) =>
      job.stage === 'interviewing' ||
      job.stage === 'offer' ||
      job.outcome === 'interview' ||
      job.outcome === 'offer',
  ).length
  const share = Math.round((replied / applied.length) * 100)
  return `${applied.length} applied · ${replied} replied (${share}%) · ${interviews} ${interviews === 1 ? 'interview' : 'interviews'}`
}
