/**
 * How far each platform got, and the funnel per tier. A platform's status only says where
 * it is now, so the day each stage was first reached is kept beside it.
 */
import { TIERS } from './ai-training'
import type { Entry, Status, Tier } from './ai-training'

export type Stages = {
  firstReplyOn: string | null
  assessedOn: string | null
  passedOn: string | null
  failedOn: string | null
  workedOn: string | null
}

export const NO_STAGES: Stages = {
  firstReplyOn: null,
  assessedOn: null,
  passedOn: null,
  failedOn: null,
  workedOn: null,
}

const ASSESSED: readonly Status[] = [
  'assessment_pending',
  'assessment_passed',
  'assessment_failed',
  'interview_invited',
  'interviewed',
  'waiting_for_work',
  'working',
]
const PASSED: readonly Status[] = [
  'assessment_passed',
  'waiting_for_work',
  'working',
]
const BEFORE_REPLY: readonly Status[] = ['not_applied', 'applied']

/**
 * Closing keeps every stage, including one only the status showed until now (an entry
 * that was imported or added part of the way through).
 */
function keptOnClose(from: Status | null, had: Stages, today: string): Stages {
  if (from === null) return had
  const keep = (day: string | null, was: boolean) => day ?? (was ? today : null)
  return {
    ...had,
    assessedOn: keep(had.assessedOn, ASSESSED.includes(from)),
    passedOn: keep(had.passedOn, PASSED.includes(from)),
    failedOn: keep(had.failedOn, from === 'assessment_failed'),
    workedOn: keep(had.workedOn, from === 'working'),
  }
}

/**
 * The stage days after a status change. `from` is null for a new entry, whose past is
 * unknown, so no reply day is noted for it. Moving a status back takes back the stages
 * past it, so a wrong pick can be undone; closing keeps them all.
 */
export function nextStages(
  from: Status | null,
  to: Status,
  had: Stages,
  today: string,
): Stages {
  if (from === to) return had
  if (to === 'closed') return keptOnClose(from, had, today)
  if (BEFORE_REPLY.includes(to)) return NO_STAGES
  const stages: Stages = {
    ...had,
    firstReplyOn:
      had.firstReplyOn ??
      (from !== null && BEFORE_REPLY.includes(from) ? today : null),
    assessedOn: ASSESSED.includes(to) ? (had.assessedOn ?? today) : null,
  }
  if (to === 'assessment_pending') {
    return { ...stages, passedOn: null, failedOn: null, workedOn: null }
  }
  if (to === 'assessment_failed') {
    return {
      ...stages,
      passedOn: null,
      failedOn: had.failedOn ?? today,
      workedOn: null,
    }
  }
  if (PASSED.includes(to)) {
    return {
      ...stages,
      passedOn: had.passedOn ?? today,
      failedOn: null,
      workedOn: to === 'working' ? (had.workedOn ?? today) : had.workedOn,
    }
  }
  return stages
}

export type TierFunnel = {
  tier: Tier | null
  tracked: number
  applied: number
  /** Got an assessment or an interview. */
  assessed: number
  passed: number
  working: number
  failed: number
  /** Passed out of those decided, or null before any is decided. */
  passRate: number | null
  /** Middle number of days from applying to their first reply, or null. */
  replyDays: number | null
}

/** Each level includes the ones past it, so the numbers only ever fall. */
function reached(e: Entry) {
  const working = Boolean(e.workedOn) || e.status === 'working'
  const passed = working || Boolean(e.passedOn) || PASSED.includes(e.status)
  const failed =
    !passed && (Boolean(e.failedOn) || e.status === 'assessment_failed')
  const assessed =
    passed || failed || Boolean(e.assessedOn) || ASSESSED.includes(e.status)
  const applied =
    assessed ||
    e.appliedOn !== null ||
    (e.status !== 'not_applied' && e.status !== 'closed')
  return { applied, assessed, passed, working, failed }
}

const days = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

/** The funnel for every tier that has a platform, A first, untiered last. */
export function tierFunnel(entries: readonly Entry[]): TierFunnel[] {
  return [...TIERS, null].flatMap((tier) => {
    const mine = entries.filter((e) => e.tier === tier)
    if (mine.length === 0) return []
    const all = mine.map(reached)
    const count = (key: keyof (typeof all)[number]) =>
      all.filter((r) => r[key]).length
    const passed = count('passed')
    const failed = count('failed')
    const waits = mine.flatMap((e) =>
      e.appliedOn && e.firstReplyOn && e.firstReplyOn >= e.appliedOn
        ? [days(e.appliedOn, e.firstReplyOn)]
        : [],
    )
    return [
      {
        tier,
        tracked: mine.length,
        applied: count('applied'),
        assessed: count('assessed'),
        passed,
        working: count('working'),
        failed,
        passRate:
          passed + failed === 0
            ? null
            : Math.round((passed / (passed + failed)) * 100),
        replyDays: median(waits),
      },
    ]
  })
}
