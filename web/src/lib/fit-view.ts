/** Pure rules for the Fit step: plain words for each state, and which result to show. */

import type {
  Evaluation,
  EvaluatedRequirement,
  EvaluationChecks,
  Importance,
  RequirementStatus,
} from './jobs-api'
import { PLAN_TITLE, QUOTA_TITLE } from './quota'

const STATUS_WORDS: Record<RequirementStatus, string> = {
  met: 'Evidence found',
  partial: 'Partly covered',
  gap: 'Gap',
  unknown: 'Not shown in your profile',
}

export const statusLabel = (status: RequirementStatus): string =>
  STATUS_WORDS[status]

/** Importance is our guess, so it is worded as a guess and never as "must". */
export const importanceLabel = (importance: Importance): string =>
  importance === 'important' ? 'Looks important' : 'Looks nice to have'

export type CheckRow = {
  label: string
  value: string
  tone: 'good' | 'warn' | 'neutral'
  note: string | null
}

const money = (amount: number, currency: string | null) =>
  `${Math.round(amount).toLocaleString('en-US')}${currency ? ` ${currency}` : ''}`

/** A closing sentence when the posting's pay was converted from another currency. */
function conversionNote(salary: EvaluationChecks['salary']): string {
  if (
    salary.converted !== true ||
    !salary.postingCurrency ||
    salary.postingOriginalMonthly == null
  ) {
    return ''
  }
  const original = `${Math.round(salary.postingOriginalMonthly).toLocaleString('en-US')} ${salary.postingCurrency}`
  const asOf = salary.ratesAsOf ? ` from ${salary.ratesAsOf}` : ''
  return ` Converted from ${original} a month at a fixed rate${asOf}, so treat it as approximate.`
}

/** The practical checks as rows, in a fixed order (coverage first when known). */
export function checkRows(checks: EvaluationChecks): CheckRow[] {
  const { salary, workMode, region } = checks
  const salaryRow: CheckRow =
    salary.status === 'meets'
      ? {
          label: 'Pay',
          value: 'Meets your floor',
          tone: 'good',
          note:
            salary.postingMonthly !== null
              ? `About ${money(salary.postingMonthly, salary.currency)} a month in the posting.${conversionNote(salary)}`
              : null,
        }
      : salary.status === 'below'
        ? {
            label: 'Pay',
            value: 'Below your floor',
            tone: 'warn',
            note:
              salary.postingMonthly !== null && salary.floorMonthly !== null
                ? `The posting is about ${money(salary.postingMonthly, salary.currency)} a month; your floor is ${money(salary.floorMonthly, salary.currency)}.${conversionNote(salary)}`
                : null,
          }
        : {
            label: 'Pay',
            value: 'Not stated, or cannot be compared',
            tone: 'neutral',
            note: null,
          }
  const modes = {
    remote: 'remote',
    hybrid: 'hybrid',
    onsite: 'on site',
  } as const
  const workRow: CheckRow =
    workMode.status === 'matches'
      ? {
          label: 'Work mode',
          value: 'Matches your track',
          tone: 'good',
          note: workMode.posting
            ? `The posting says ${modes[workMode.posting]}.`
            : null,
        }
      : workMode.status === 'differs'
        ? {
            label: 'Work mode',
            value: 'Differs from your track',
            tone: 'warn',
            note: workMode.posting
              ? `The posting says ${modes[workMode.posting]}.`
              : null,
          }
        : {
            label: 'Work mode',
            value: 'Not clear from the posting',
            tone: 'neutral',
            note: null,
          }
  const regionRow: CheckRow =
    region.status === 'compatible'
      ? {
          label: 'Region',
          value: 'Compatible',
          tone: 'good',
          note: region.region,
        }
      : region.status === 'mismatch'
        ? {
            label: 'Region',
            value: 'May not hire where you are',
            tone: 'warn',
            note: region.region,
          }
        : region.status === 'unclear'
          ? {
              label: 'Region',
              value: 'Unclear',
              tone: 'neutral',
              note: region.region,
            }
          : {
              label: 'Region',
              value: 'No region limit found',
              tone: 'neutral',
              note: null,
            }
  const { coverage } = checks
  const coverageRows: CheckRow[] =
    coverage && coverage.total > 0
      ? [
          {
            label: 'Coverage',
            value: `${coverage.matched} of ${coverage.total} requirements shown (${coverage.percent}%)`,
            tone: coverage.low ? 'warn' : 'good',
            note: coverage.low
              ? `Below ${coverage.floor}%: a recruiter may set this CV aside. Check the gaps before you apply.`
              : null,
          },
        ]
      : []
  return [...coverageRows, salaryRow, workRow, regionRow]
}

/** Requirements worth reading first: gaps, then unknowns, then partial, then met. */
const ORDER: Record<RequirementStatus, number> = {
  gap: 0,
  unknown: 1,
  partial: 2,
  met: 3,
}

export function sortRequirements(
  reqs: readonly EvaluatedRequirement[],
): EvaluatedRequirement[] {
  return reqs
    .map((r, at) => ({ r, at }))
    .sort(
      (a, b) =>
        ORDER[a.r.status] - ORDER[b.r.status] ||
        (a.r.importance === b.r.importance
          ? 0
          : a.r.importance === 'important'
            ? -1
            : 1) ||
        a.at - b.at,
    )
    .map((x) => x.r)
}

/** The kept result for one track, or null. */
export const evaluationFor = (
  evaluations: readonly Evaluation[],
  trackId: string,
): Evaluation | null => evaluations.find((e) => e.trackId === trackId) ?? null

/** The track to show first: the one the caller chose if it still exists, else the first. */
export function pickTrack(
  tracks: readonly { id: string }[],
  chosen: string | null,
): string | null {
  if (chosen && tracks.some((t) => t.id === chosen)) return chosen
  return tracks[0]?.id ?? null
}

const WORD = /[a-z0-9+#.]+/g
// Words that say little about the kind of work, the same as the search's weak words.
const WEAK = new Set([
  'senior',
  'sr',
  'lead',
  'staff',
  'principal',
  'junior',
  'jr',
  'mid',
  'the',
  'a',
  'an',
  'of',
  'and',
  'for',
  'in',
  'at',
  'engineer',
  'developer',
  'software',
  'remote',
  'specialist',
  'manager',
])
const strongWords = (text: string): string[] =>
  (text.toLowerCase().match(WORD) ?? [])
    .map((w) => w.replace(/\.+$/, ''))
    .filter((w) => w && !WEAK.has(w))

/**
 * The one track a job's page uses for the fit check and the CV: the one already chosen
 * or prepared, else the one whose name (counted double) and target roles share the most
 * words with the job's title, else the first.
 */
export function bestTrack(
  tracks: readonly {
    id: string
    name: string
    preferences?: { targetRoles: string[] }
  }[],
  title: string,
  chosen: string | null,
): string | null {
  if (chosen && tracks.some((t) => t.id === chosen)) return chosen
  const words = new Set(strongWords(title))
  let best: string | null = tracks[0]?.id ?? null
  let most = 0
  for (const t of tracks) {
    // A word in the track's own name counts double: it is what the person called it.
    const named = new Set(strongWords(t.name))
    const roles = new Set(
      strongWords((t.preferences?.targetRoles ?? []).join(' ')),
    )
    const shared =
      2 * [...named].filter((w) => words.has(w)).length +
      [...roles].filter((w) => words.has(w) && !named.has(w)).length
    if (shared > most) {
      most = shared
      best = t.id
    }
  }
  return best
}

/** "Uses 1 fit check and 1 CV. You have 12 and 5 left." from the allowance. */
export function readyLine(left: {
  fit: number | null
  cv: number | null
}): string | null {
  if (left.fit === null || left.cv === null) return null
  return `Uses 1 fit check and 1 CV. You have ${left.fit} and ${left.cv} left.`
}

type Copy = {
  title: string
  body: string
  action: 'retry' | 'profile' | 'none'
}

/** Calm wording for an evaluation error code; never shows a code or a raw message. */
export function fitCopy(code: string): Copy {
  switch (code) {
    case 'guest_limit':
      return {
        title: 'That is all a guest can try',
        body: 'Create a free account to check more jobs and keep your work.',
        action: 'none',
      }
    case 'guest_busy':
      return {
        title: 'A lot of people are trying it today',
        body: 'Come back a little later, or create a free account to carry on now.',
        action: 'none',
      }
    case 'no_confirmed_profile':
      return {
        title: 'Confirm some of your profile first',
        body: 'The fit check only uses facts you have confirmed. Review your profile, then come back.',
        action: 'profile',
      }
    case 'no_requirements':
      return {
        title: 'We could not find requirements in this posting',
        body: 'The text may be too short or not a job description. Nothing was saved.',
        action: 'none',
      }
    case 'ai_not_configured':
      return {
        title: 'The fit check is not switched on',
        body: 'No model is set up on this machine yet. Nothing was saved.',
        action: 'none',
      }
    case 'plan_required':
      return {
        title: PLAN_TITLE,
        body: 'Your current plan does not include this. Nothing was changed.',
        action: 'none',
      }
    case 'quota_reached':
      return {
        title: QUOTA_TITLE,
        body: 'This allowance is used up. Plan and billing shows when it renews.',
        action: 'none',
      }
    case 'ai_unavailable':
    case 'ai_output_invalid':
      return {
        title: 'The fit check did not finish',
        body: 'The model did not give a usable answer. Nothing was saved. Try again.',
        action: 'retry',
      }
    case 'not_found':
      return {
        title: 'That track or job is no longer there',
        body: 'It may have been removed in another tab. Reload the page.',
        action: 'none',
      }
    case 'network':
      return {
        title: 'We could not reach Jobmigo',
        body: 'Check your connection and try again. Nothing changed.',
        action: 'retry',
      }
    default:
      return {
        title: 'Something went wrong',
        body: 'Try again in a moment. Nothing was saved.',
        action: 'retry',
      }
  }
}
