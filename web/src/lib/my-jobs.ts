/** My jobs: every job under one of four headings, by whose turn it is. Fixed rules. */

import type { Job } from './jobs-api'
import { fixLine } from './today'
import type { TodayCard } from './today'
import { appliedNote, followUpNote, outcomeLabel } from './tracking-view'

export type JobLine = {
  job: Job
  note: string
  /** What pressing it does: ask on Today, open its page, or say what happened. */
  press: 'today' | 'page' | 'tell' | 'hidden'
}

export type JobGroups = {
  turn: JobLine[]
  writing: JobLine[]
  waiting: JobLine[]
  finished: JobLine[]
}

type Waiting = Extract<TodayCard, { job: Job }>

function cardNote(card: Waiting): string {
  switch (card.kind) {
    case 'sent':
      return 'Did you send it?'
    case 'ready':
      return fixLine(card.prepared.toFix) ?? 'CV is ready'
    case 'decide':
      return 'Still want it?'
    case 'stuck':
      return card.prepared.status === 'needs_profile'
        ? 'Check your profile'
        : 'CV did not finish'
  }
}

/** Where a job that was applied to stands, in a few words. */
function standing(job: Job, today: Date): string {
  if (job.outcome === 'not_now' || job.outcome === 'referred') {
    return followUpNote(job, today)?.text ?? outcomeLabel(job.outcome)
  }
  if (job.repliedAt) return 'They replied'
  return appliedNote(job.appliedAt, today) ?? 'Applied'
}

function ending(job: Job): string {
  if (job.outcome === 'rejected') return 'They said no'
  if (job.outcome === 'no_response') return 'No answer'
  return job.outcome ? outcomeLabel(job.outcome) : 'Closed'
}

export function jobGroups(
  input: {
    jobs: readonly Job[]
    hidden: readonly Job[]
    /** The questions on Today, so both pages always say the same. */
    cards: readonly TodayCard[]
    writing: ReadonlySet<string>
  },
  today: Date = new Date(),
): JobGroups {
  const asked = input.cards.filter((c): c is Waiting => 'job' in c)
  const askedIds = new Set(asked.map((c) => c.job.id))
  const groups: JobGroups = {
    turn: asked.map((c) => ({ job: c.job, note: cardNote(c), press: 'today' })),
    writing: [],
    waiting: [],
    finished: [],
  }
  for (const job of input.jobs) {
    if (askedIds.has(job.id)) continue
    if (job.stage === 'closed' || job.outcome === 'rejected') {
      groups.finished.push({ job, note: ending(job), press: 'tell' })
    } else if (job.stage === 'offer' || job.stage === 'interviewing') {
      const note = job.stage === 'offer' ? 'Offer' : 'Interview'
      groups.turn.push({ job, note, press: 'tell' })
    } else if (job.stage === 'applied') {
      groups.waiting.push({ job, note: standing(job, today), press: 'tell' })
    } else if (input.writing.has(job.id)) {
      groups.writing.push({ job, note: '', press: 'page' })
    } else {
      groups.turn.push({ job, note: 'Not started', press: 'page' })
    }
  }
  // By the day applied, which taking an answer back does not change.
  groups.waiting.sort((a, b) =>
    (b.job.appliedAt ?? '').localeCompare(a.job.appliedAt ?? ''),
  )
  groups.finished.sort((a, b) =>
    b.job.stageChangedAt.localeCompare(a.job.stageChangedAt),
  )
  for (const job of input.hidden) {
    groups.finished.push({ job, note: 'Hidden', press: 'hidden' })
  }
  return groups
}
