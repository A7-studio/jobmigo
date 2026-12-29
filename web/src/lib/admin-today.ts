/** What the admin Today page shows: what is late, due and gone quiet, in one place. */
import {
  TIERS,
  addDays,
  dueOn,
  inputOf,
  isOver,
  needsNextStep,
} from './ai-training'
import type { Entry, EntryInput, Tier } from './ai-training'

/** Days without news before a started platform counts as quiet. */
export const QUIET_DAYS = 14
/** How many platforms to suggest signing up to next. */
export const SIGN_UP_NEXT = 3

export type TodayView = {
  late: Entry[]
  dueToday: Entry[]
  thisWeek: Entry[]
  noNextStep: Entry[]
  quiet: Entry[]
  signUpNext: Entry[]
  counts: {
    /** Platforms still open, per tier; "none" has no tier yet. */
    byTier: Record<Tier | 'none', number>
    assessments: number
    interviews: number
    quiet: number
  }
}

const byDue = (a: Entry, b: Entry) =>
  (dueOn(a) ?? '').localeCompare(dueOn(b) ?? '') ||
  a.platform.localeCompare(b.platform)

/** Started and still waiting on someone: these are the ones that go quiet. */
const inFlight = (e: Entry) =>
  !isOver(e) && e.status !== 'not_applied' && e.status !== 'working'

/** The last day anything happened, YYYY-MM-DD. */
const lastNews = (e: Entry) => e.lastContactOn ?? e.updatedAt.slice(0, 10)

export function todayView(entries: readonly Entry[], today: string): TodayView {
  const open = entries.filter((e) => !isOver(e))
  const dated = open.filter((e) => dueOn(e) !== null)
  const weekEnd = addDays(today, 7)
  const quietBefore = addDays(today, -QUIET_DAYS)

  const quiet = entries
    .filter(
      (e) =>
        inFlight(e) &&
        lastNews(e) < quietBefore &&
        // A step planned for later is not forgotten.
        (dueOn(e) ?? today) <= today,
    )
    .sort((a, b) => lastNews(a).localeCompare(lastNews(b)))

  const byTier = { A: 0, B: 0, C: 0, D: 0, none: 0 }
  for (const e of open) byTier[e.tier ?? 'none'] += 1

  const tierRank = (e: Entry) =>
    e.tier === null ? TIERS.length : TIERS.indexOf(e.tier)

  return {
    late: dated.filter((e) => dueOn(e)! < today).sort(byDue),
    dueToday: dated.filter((e) => dueOn(e) === today).sort(byDue),
    thisWeek: dated
      .filter((e) => dueOn(e)! > today && dueOn(e)! <= weekEnd)
      .sort(byDue),
    // A quiet one is listed under quiet only.
    noNextStep: entries
      .filter((e) => needsNextStep(e) && !quiet.includes(e))
      .sort(byDue),
    quiet,
    signUpNext: entries
      .filter(
        (e) =>
          e.status === 'not_applied' &&
          e.kenya !== 'no' &&
          e.tier !== 'D' &&
          dueOn(e) === null,
      )
      .sort(
        (a, b) =>
          tierRank(a) - tierRank(b) || a.platform.localeCompare(b.platform),
      )
      .slice(0, SIGN_UP_NEXT),
    counts: {
      byTier,
      assessments: open.filter((e) => e.status === 'assessment_pending').length,
      interviews: open.filter((e) => e.status === 'interview_invited').length,
      quiet: quiet.length,
    },
  }
}

/** Days a snooze pushes a next step back. */
export const SNOOZE_DAYS = 3

/** The step is done: clear it and note the contact, so a new step gets asked for. */
export const markDone = (entry: Entry, today: string): EntryInput => ({
  ...inputOf(entry),
  nextStep: '',
  nextStepOn: null,
  assessmentDueOn:
    entry.assessmentDueOn !== null && entry.assessmentDueOn <= today
      ? null
      : entry.assessmentDueOn,
  lastContactOn: today,
})

export const snooze = (entry: Entry, today: string): EntryInput => ({
  ...inputOf(entry),
  nextStepOn: addDays(today, SNOOZE_DAYS),
})

export const close = (entry: Entry): EntryInput => ({
  ...inputOf(entry),
  status: 'closed',
})

/** Signed up today: wait a week for the first email from them. */
export const signedUp = (entry: Entry, today: string): EntryInput => ({
  ...inputOf(entry),
  status: 'applied',
  appliedOn: today,
  lastContactOn: today,
  nextStep: 'Check for their assessment or welcome email',
  nextStepOn: addDays(today, 7),
})

/** Whether the item is due because of its assessment rather than its next step. */
export const dueForAssessment = (entry: Entry) =>
  entry.assessmentDueOn !== null && entry.assessmentDueOn === dueOn(entry)
