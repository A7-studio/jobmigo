/** My jobs: every job under one of four headings, by whose turn it is. Fixed rules. */

import type { EvaluatedRequirement, Job } from './jobs-api'
import { fixLine } from './today'
import type { JobCard, TodayCard } from './today'
import {
  appliedNote,
  daysUntil,
  followUpNote,
  outcomeLabel,
} from './tracking-view'

export type JobLine = {
  job: Job
  note: string
  /** What it waits on: a question with its own card, news, a start, or nothing. */
  asks: 'card' | 'news' | 'start' | 'writing' | 'hidden'
  card?: JobCard
}

export type JobGroups = {
  turn: JobLine[]
  writing: JobLine[]
  waiting: JobLine[]
  finished: JobLine[]
}

function cardNote(card: JobCard): string {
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

const shortDay = (at: Date) =>
  at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** "Interview 6 Jan" while it is still to come, else "Interview". */
function interviewNote(job: Job, today: Date): string {
  const days = job.interviewedOn ? daysUntil(job.interviewedOn, today) : null
  return days !== null && days >= 0
    ? `Interview ${shortDay(new Date(`${job.interviewedOn}T00:00:00`))}`
    : 'Interview'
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
  const asked = input.cards.filter((c): c is JobCard => 'job' in c)
  const askedIds = new Set(asked.map((c) => c.job.id))
  const groups: JobGroups = {
    turn: asked.map((card) => ({
      job: card.job,
      note: cardNote(card),
      asks: 'card',
      card,
    })),
    writing: [],
    waiting: [],
    finished: [],
  }
  for (const job of input.jobs) {
    if (askedIds.has(job.id)) continue
    if (job.stage === 'closed' || job.outcome === 'rejected') {
      groups.finished.push({ job, note: ending(job), asks: 'news' })
    } else if (job.stage === 'offer' || job.stage === 'interviewing') {
      const note = job.stage === 'offer' ? 'Offer' : interviewNote(job, today)
      groups.turn.push({ job, note, asks: 'news' })
    } else if (job.stage === 'applied') {
      groups.waiting.push({ job, note: standing(job, today), asks: 'news' })
    } else if (input.writing.has(job.id)) {
      groups.writing.push({ job, note: 'Writing', asks: 'writing' })
    } else {
      groups.turn.push({ job, note: 'Not started', asks: 'start' })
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
    groups.finished.push({ job, note: 'Removed', asks: 'hidden' })
  }
  return groups
}

export const STEPS = ['CV ready', 'Applied', 'Interview', 'Offer'] as const

/** The last step reached, or -1 when the CV is not ready yet. */
export function stepOf({ job, card }: Pick<JobLine, 'job' | 'card'>): number {
  if (job.stage === 'offer' || job.outcome === 'offer') return 3
  if (
    job.stage === 'interviewing' ||
    job.outcome === 'interview' ||
    job.interviewedOn
  )
    return 2
  if (job.stage === 'applied' || job.appliedAt) return 1
  return card?.kind === 'ready' || card?.kind === 'sent' ? 0 : -1
}

/** The day of each step, only where it was kept. */
export function stepDays(job: Job, cvAt?: string): (string | undefined)[] {
  const said = (iso: string | null | undefined) =>
    iso ? shortDay(new Date(iso)) : undefined
  return [
    said(cvAt),
    said(job.appliedAt),
    said(job.interviewedOn && `${job.interviewedOn}T00:00:00`),
    job.stage === 'offer' ? said(job.stageChangedAt) : undefined,
  ]
}

/** "4 applied, 1 interview": every one so far, also those that ended. */
export function tally(jobs: readonly Job[]): {
  applied: number
  interviews: number
} {
  const steps = jobs.map((job) => stepOf({ job }))
  return {
    applied: steps.filter((s) => s >= 1).length,
    interviews: steps.filter((s) => s >= 2).length,
  }
}

/**
 * What they asked for, most important first. What we could not tell is left out. A tick
 * needs a fact from the profile behind it, the same rule the "Have you done this?" uses.
 */
export function wantedList(
  requirements: readonly EvaluatedRequirement[],
  most = 5,
): { need: string; have: boolean }[] {
  return requirements
    .filter((r) => r.status !== 'unknown')
    .sort(
      (a, b) =>
        Number(b.importance === 'important') -
        Number(a.importance === 'important'),
    )
    .slice(0, most)
    .map((r) => ({ need: r.need, have: r.evidence.length > 0 }))
}
