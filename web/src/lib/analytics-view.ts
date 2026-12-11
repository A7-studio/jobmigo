/** Pure counting rules behind the analytics page. */

import { STATUSES, isInterviewed } from './ai-training'
import type { Entry, Status } from './ai-training'
import type { SentMessage, Targets } from './analytics-api'
import type { Job } from './jobs-api'
import { dayFrom, followUpNote } from './tracking-view'

export const WEEKS = 8

export type Week = { start: string; count: number }

/** The Monday of the week holding `day`, in the person's own time. */
const monday = (day: Date) =>
  new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate() - ((day.getDay() + 6) % 7),
  )

/** Applications sent in each of the last `weeks` weeks, oldest first. */
export function applicationsByWeek(
  jobs: readonly Pick<Job, 'appliedAt'>[],
  today: Date,
  weeks = WEEKS,
): Week[] {
  const current = monday(today)
  const counts = new Map(
    Array.from({ length: weeks }, (_, i) => [
      dayFrom(current, -7 * (weeks - 1 - i)),
      0,
    ]),
  )
  for (const job of jobs) {
    if (!job.appliedAt) continue
    const week = dayFrom(monday(new Date(job.appliedAt)), 0)
    const count = counts.get(week)
    if (count !== undefined) counts.set(week, count + 1)
  }
  return [...counts].map(([start, count]) => ({ start, count }))
}

/** Applications sent, how many got an answer, and that as a whole percentage. */
export function replyShare(
  jobs: readonly Pick<Job, 'appliedAt' | 'repliedAt'>[],
) {
  const applied = jobs.filter((job) => job.appliedAt !== null)
  const replied = applied.filter((job) => job.repliedAt !== null).length
  const percent = applied.length
    ? Math.round((replied / applied.length) * 100)
    : 0
  return { applied: applied.length, replied, percent }
}

export type Interview = {
  key: string
  name: string
  /** YYYY-MM-DD, or null when only the fact was recorded. */
  day: string | null
  /** Set for a job; an AI training entry has none. */
  jobId: string | null
}

/** Every interview recorded, from jobs and AI training, newest first. */
export function interviewsDone(
  jobs: readonly Job[],
  entries: readonly Entry[],
): Interview[] {
  const fromJobs = jobs
    .filter((job) => job.interviewedOn !== null)
    .map((job) => ({
      key: job.id,
      name: `${job.company}, ${job.title}`,
      day: job.interviewedOn,
      jobId: job.id,
    }))
  const fromTraining = entries.filter(isInterviewed).map((entry) => ({
    key: entry.id,
    name: entry.role ? `${entry.platform}, ${entry.role}` : entry.platform,
    day: entry.interviewedOn,
    jobId: null,
  }))
  return [...fromJobs, ...fromTraining].sort((a, b) =>
    (b.day ?? '').localeCompare(a.day ?? ''),
  )
}

/** Jobs whose follow-up day has come, the longest waiting first. */
export function dueFollowUps(jobs: readonly Job[], today: Date): Job[] {
  return jobs
    .filter((job) => job.status === 'saved' && followUpNote(job, today)?.due)
    .sort((a, b) => (a.followUpOn ?? '').localeCompare(b.followUpOn ?? ''))
}

/** AI training entries grouped by status, in the tracker's order, empty groups left out. */
export function byStatus(
  entries: readonly Entry[],
): { status: Status; entries: Entry[] }[] {
  return STATUSES.map((status) => ({
    status,
    entries: entries.filter((e) => e.status === status),
  })).filter((group) => group.entries.length > 0)
}

const isQualified = (job: Pick<Job, 'priority'>) =>
  job.priority === 1 || job.priority === 2

/** How many of these days fall in each of the last `weeks` weeks, oldest first. */
function perWeek(
  days: readonly string[],
  today: Date,
  weeks: number,
): number[] {
  const current = monday(today)
  const starts = Array.from({ length: weeks }, (_, i) =>
    dayFrom(current, -7 * (weeks - 1 - i)),
  )
  const counts = starts.map(() => 0)
  for (const day of days) {
    const index = starts.indexOf(dayFrom(monday(new Date(day)), 0))
    if (index >= 0) counts[index] += 1
  }
  return counts
}

/** Weekdays (Monday to Friday) from Monday up to and including `today`. */
export const weekdaysSoFar = (today: Date) =>
  Math.min(5, ((today.getDay() + 6) % 7) + 1)

export type WeekProgress = {
  found: number
  foundTarget: number
  sent: number
  sentTarget: number
  followUps: number
  qualifiedApplied: number
  goal: number
}

/** This week against the targets, and all qualified applications against the goal. */
export function weekProgress(
  jobs: readonly Job[],
  sent: readonly SentMessage[],
  targets: Targets,
  today: Date,
): WeekProgress {
  const found = perWeek(
    jobs.filter(isQualified).map((job) => job.createdAt),
    today,
    1,
  )[0]
  const applied = perWeek(
    jobs.flatMap((job) => (job.appliedAt ? [job.appliedAt] : [])),
    today,
    1,
  )[0]
  const followUps = perWeek(
    sent.filter((m) => m.kind === 'follow_up').map((m) => m.sentAt),
    today,
    1,
  )[0]
  return {
    found,
    foundTarget: targets.foundPerWeek,
    sent: applied,
    sentTarget: weekdaysSoFar(today) * targets.sentPerWeekday,
    followUps,
    qualifiedApplied: jobs.filter((j) => j.appliedAt && isQualified(j)).length,
    goal: targets.goalTotal,
  }
}

export const MIN_TO_JUDGE = 20

export type ReviewRow = {
  group: string
  label: string
  applied: number
  messaged: number
  replied: number
  interviews: number
  offers: number
  percent: number
  /** What to do next, or why it is too early to say. */
  hint: string | null
}

export type ReviewGroup = 'priority' | 'channel'

const PRIORITY_NAMES = ['Top pick', 'Good fit', 'Long shot', 'Not decided']
const CHANNEL_NAMES: Record<string, string> = {
  email: 'Email',
  linkedin: 'LinkedIn',
  other: 'Something else',
  none: 'No message',
}

const hasInterview = (job: Job) =>
  job.interviewedOn !== null ||
  job.stage === 'interviewing' ||
  job.stage === 'offer' ||
  job.outcome === 'interview' ||
  job.outcome === 'offer'
const hasOffer = (job: Job) => job.stage === 'offer' || job.outcome === 'offer'

/** What the numbers of one group say to do, in plain words; null when all is well. */
export function reviewHint(row: Omit<ReviewRow, 'hint'>): string | null {
  if (row.applied < MIN_TO_JUDGE) {
    return `Too early to judge (${row.applied} of ${MIN_TO_JUDGE}).`
  }
  if (row.percent < 5) {
    return 'Check that emails arrive (a tracker such as Streak shows opens) and that the address was verified. If they are opened, rework the message.'
  }
  if (row.replied > 0 && row.interviews === 0) {
    return 'Ask for specific feedback on the next three declines.'
  }
  if (row.interviews > 0 && row.offers === 0) {
    return 'Practise interviews: the applications are working.'
  }
  return null
}

/** Results of applications grouped by priority or by the first channel used. */
export function reviewBy(
  jobs: readonly Job[],
  sent: readonly SentMessage[],
  by: ReviewGroup,
): ReviewRow[] {
  const first = new Map<string, string>()
  for (const message of sent) {
    if (!first.has(message.jobId)) first.set(message.jobId, message.channel)
  }
  const order =
    by === 'priority'
      ? ['1', '2', '3', 'none']
      : ['email', 'linkedin', 'other', 'none']
  const key = (job: Job) =>
    by === 'priority'
      ? String(job.priority ?? 'none')
      : (first.get(job.id) ?? 'none')
  const applied = jobs.filter((job) => job.appliedAt !== null)
  return order.flatMap((group) => {
    const members = applied.filter((job) => key(job) === group)
    if (members.length === 0) return []
    const replied = members.filter((job) => job.repliedAt !== null).length
    const row = {
      group,
      label:
        by === 'priority'
          ? PRIORITY_NAMES[group === 'none' ? 3 : Number(group) - 1]
          : CHANNEL_NAMES[group],
      applied: members.length,
      messaged: members.filter((job) => first.has(job.id)).length,
      replied,
      interviews: members.filter(hasInterview).length,
      offers: members.filter(hasOffer).length,
      percent: Math.round((replied / members.length) * 100),
    }
    return [{ ...row, hint: reviewHint(row) }]
  })
}

/** Notes on pace, from the two weeks before this one. */
export function paceHints(
  jobs: readonly Job[],
  targets: Targets,
  today: Date,
): string[] {
  const applied = perWeek(
    jobs.flatMap((job) => (job.appliedAt ? [job.appliedAt] : [])),
    today,
    3,
  ).slice(0, 2)
  const found = perWeek(
    jobs.filter(isQualified).map((job) => job.createdAt),
    today,
    3,
  ).slice(0, 2)
  const hints: string[] = []
  if (applied.every((n) => n < targets.sentPerWeekday * 5)) {
    hints.push(
      'You sent fewer than your target two weeks running. You may be spending too long on each one: treat more jobs as Good fit.',
    )
  }
  if (found.every((n) => n < targets.foundPerWeek)) {
    hints.push(
      'You found fewer than your target two weeks running. Widen the search: add nearby job titles or another source.',
    )
  }
  return hints
}
