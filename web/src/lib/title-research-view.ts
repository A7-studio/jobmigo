/** Shapes and words for "what these jobs ask for". */

export type Coverage = 'covered' | 'unconfirmed' | 'gap'
export type Source = {
  jobId: string
  title: string | null
  company: string | null
  quote: string
}
export type Skill = { text: string; count: number; sources: Source[] }
export type Problem = Skill & {
  coverage: Coverage
  facts: { kind: string; id: string; text: string }[]
}
export type TitleResearch = {
  trackId: string
  limit: number
  picks: { jobId: string; title: string; company: string }[]
  status: 'none' | 'running' | 'ready' | 'failed'
  code: string | null
  outOfDate: boolean
  result: {
    analysed: number
    picked: number
    problems: Problem[]
    skills: Skill[]
  } | null
}

/** Below this many postings, a repeat says little. */
export const FEW_POSTINGS = 10

export const COVERAGE: Record<Coverage, { label: string; advice: string }> = {
  covered: {
    label: 'Covered',
    advice: 'Your confirmed facts show this.',
  },
  unconfirmed: {
    label: 'Not confirmed yet',
    advice: 'Check these facts on your profile and confirm the true ones.',
  },
  gap: {
    label: 'Gap',
    advice: 'Nothing in your profile shows this yet.',
  },
}

const ERRORS: Record<string, string> = {
  no_picks: 'Mark at least one job you could do, then try again.',
  no_profile: 'Add your CV first, then try again.',
  plan_required: 'Job study comes with the Pro pass. See Plan and billing.',
  quota_reached:
    'You have used this month’s allowance for studying jobs. What was already read is kept.',
  too_many_picks: 'You can mark 25 jobs. Remove one to add another.',
  too_many_running: 'Wait for your other study to finish.',
  wrong_type: 'That job is a different type of work.',
  interrupted: 'The work stopped part way. Try again.',
  ai_unavailable: 'The AI service is not answering. Try again shortly.',
  ai_output_invalid: 'We could not read these postings. Try again.',
  guest_limit: 'Create a free account to use this.',
  network: 'Check your connection and try again.',
}

export const researchError = (code: string | null): string =>
  ERRORS[code ?? ''] ?? 'Something went wrong. Nothing was lost.'

export const inPostings = (count: number, analysed: number): string =>
  `In ${count} of ${analysed} ${analysed === 1 ? 'posting' : 'postings'}`

/** The one button the panel offers, or null when there is nothing to start. */
export function studyAction(research: TitleResearch): string | null {
  if (research.picks.length === 0 || research.status === 'running') return null
  if (research.status === 'failed') return 'Try again'
  if (research.status === 'none') return 'Study these jobs'
  const result = research.result
  const unread = result !== null && result.analysed < result.picked
  return research.outOfDate || unread ? 'Study again' : null
}

/** A plain line about how much to trust the counts, or null when nothing needs saying. */
export function caution(research: TitleResearch): string | null {
  const result = research.result
  const advice = `Mark at least ${FEW_POSTINGS} before relying on`
  if (!result) {
    // Said before the first study, while marking more still costs nothing.
    const marked = research.picks.length
    return marked > 0 && marked < FEW_POSTINGS
      ? `Only ${marked} marked. ${advice} the counts.`
      : null
  }
  const unread = result.picked - result.analysed
  const parts: string[] = []
  if (result.picked < FEW_POSTINGS) {
    parts.push(`Only ${result.analysed} read. ${advice} these counts.`)
  } else if (result.analysed < FEW_POSTINGS) {
    parts.push(`Only ${result.analysed} read, so treat these counts with care.`)
  }
  if (unread > 0) parts.push(`${unread} could not be read.`)
  return parts.length > 0 ? parts.join(' ') : null
}
