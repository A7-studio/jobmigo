/** Pure counting rules behind the analytics page. */

import { STATUSES, isInterviewed } from './ai-training'
import type { Entry, Status } from './ai-training'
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
