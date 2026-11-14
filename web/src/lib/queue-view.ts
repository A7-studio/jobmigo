/** Pure rules for the Today queue: what needs the person next, in order. */

import type { Job } from './jobs-api'
import type { PreparationItem } from './prepare-api'
import { appliedNote, followUpNote } from './tracking-view'

export type QueueKind = 'followup' | 'ready' | 'decide' | 'preparing'

export type QueueItem = {
  key: string
  kind: QueueKind
  jobId: string
  title: string
  company: string
  /** One plain line saying why it is here. */
  note: string
  /** The one main button. */
  action: string
}

const DAY = 86_400_000
const NUDGE_AFTER_DAYS = 7
const ORDER: QueueKind[] = ['followup', 'ready', 'decide', 'preparing']

/**
 * The next steps, most time-sensitive first: follow-ups that are due, applications ready
 * to review, jobs that need a decision, and work still being prepared. Only jobs that are
 * saved count; a dismissed job never shows up.
 */
export function buildQueue(
  jobs: readonly Job[],
  preparations: readonly PreparationItem[],
  now: Date = new Date(),
): QueueItem[] {
  const prepared = new Map(preparations.map((p) => [p.jobId, p]))
  const items: QueueItem[] = []
  for (const job of jobs) {
    if (job.status !== 'saved') continue
    const base = { jobId: job.id, title: job.title, company: job.company }
    const chase = followUpNote(job, now)
    if (job.stage === 'applied') {
      const days =
        job.appliedAt === null
          ? 0
          : Math.floor(
              (now.getTime() - new Date(job.appliedAt).getTime()) / DAY,
            )
      const finished = job.outcome === 'rejected' || job.outcome === 'offer'
      if (chase?.due && !finished) {
        items.push({
          ...base,
          key: `${job.id}:followup`,
          kind: 'followup',
          note: `${chase.text}. ${appliedNote(job.appliedAt, now) ?? ''}`.trim(),
          action: 'Follow up',
        })
      } else if (
        job.followUpOn === null &&
        job.outcome === null &&
        days >= NUDGE_AFTER_DAYS
      ) {
        items.push({
          ...base,
          key: `${job.id}:followup`,
          kind: 'followup',
          note: `${appliedNote(job.appliedAt, now) ?? 'Applied'}. Any news?`,
          action: 'Update it',
        })
      }
      continue
    }
    if (job.stage !== 'saved' && job.stage !== 'preparing') continue
    const prep = prepared.get(job.id)
    if (!prep) continue
    if (prep.status === 'ready') {
      items.push({
        ...base,
        key: `${job.id}:ready`,
        kind: 'ready',
        note: 'Your application is ready to review.',
        action: 'Review and apply',
      })
    } else if (prep.status === 'needs_decision') {
      items.push({
        ...base,
        key: `${job.id}:decide`,
        kind: 'decide',
        note:
          prep.band === 'poor'
            ? 'Looks like a weak fit. Your call.'
            : 'Looks like a stretch. Your call.',
        action: 'Take a look',
      })
    } else if (prep.status === 'running') {
      items.push({
        ...base,
        key: `${job.id}:preparing`,
        kind: 'preparing',
        note: 'Getting this ready for you…',
        action: 'Open',
      })
    }
  }
  return items.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
}

/** The line under the heading when the queue is empty. */
export const EMPTY_QUEUE =
  'You are all caught up. Paste a job you found above, or look at the jobs we found for you below.'
