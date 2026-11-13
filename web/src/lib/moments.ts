/** Pure rules for the moments worth marking: what happened, and what to say about it. */

import type { Outcome, Stage } from './jobs-api'

export type MomentKind =
  'first_application' | 'interview' | 'offer' | 'rejected'

export type Moment = {
  kind: MomentKind
  title: string
  body: string
  /** Confetti is for the two wins that matter: an interview and an offer. */
  confetti: boolean
}

type Standing = { stage: Stage; outcome: Outcome | null }

const BEFORE_APPLYING: readonly Stage[] = ['saved', 'preparing']

/**
 * The moment a change to a job deserves, or null. `appliedBefore` is how many jobs the
 * person had already applied to, so the first application is the first, once.
 */
export function momentFor(
  before: Standing,
  after: Standing,
  appliedBefore: number,
): Moment | null {
  if (after.stage === 'offer' && before.stage !== 'offer') {
    return {
      kind: 'offer',
      title: 'You got an offer!',
      body: 'This is what all that effort was for. Take a moment to enjoy it before you decide.',
      confetti: true,
    }
  }
  if (after.stage === 'interviewing' && before.stage !== 'interviewing') {
    return {
      kind: 'interview',
      title: 'You got an interview!',
      body: 'Well done. Your application did its job. Keep the posting and your CV open as you prepare.',
      confetti: true,
    }
  }
  if (after.outcome === 'rejected' && before.outcome !== 'rejected') {
    return {
      kind: 'rejected',
      title: 'That one did not work out',
      body: 'It happens to strong candidates too, and it says little about you. Your next jobs are waiting on Today.',
      confetti: false,
    }
  }
  if (
    after.stage === 'applied' &&
    BEFORE_APPLYING.includes(before.stage) &&
    appliedBefore === 0
  ) {
    return {
      kind: 'first_application',
      title: 'Your first application is in',
      body: 'That is the hardest step. We set a reminder to follow up in a week.',
      confetti: false,
    }
  }
  return null
}
