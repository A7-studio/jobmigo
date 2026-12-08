/** Pure rules for getting a job ready: the steps the person watches, and what to say. */

import type { Preparation, PreparationItem } from './prepare-api'
import { PLAN_TITLE, QUOTA_TITLE } from './quota'

export type LoaderStep = { label: string; state: 'done' | 'active' | 'todo' }

const STEPS = [
  'Reading the posting',
  'Comparing it with your experience',
  'Writing your CV and cover letter',
  'Checking every line against your facts',
] as const

/** The steps with a mark each: what is done, what is happening, what is next. */
export function loaderSteps(step: Preparation['step']): LoaderStep[] {
  // The fit check is reading, then comparing; the documents are writing, then checking.
  const active = step === 'fit' ? 1 : step === 'kit' ? 2 : STEPS.length
  return STEPS.map((label, i) => ({
    label,
    state: i < active ? 'done' : i === active ? 'active' : 'todo',
  }))
}

/** What a stretch or weak verdict means for the person, in plain words. */
export function verdictAdvice(band: string | null): {
  title: string
  body: string
} {
  if (band === 'poor') {
    return {
      title: 'This one looks like a weak fit',
      body: 'Your profile covers little of what the posting asks. You can still prepare an application, but your time may be better spent on a closer match.',
    }
  }
  return {
    title: 'This one is a stretch',
    body: 'You match much of it, but there is a gap worth knowing about before you spend time on it. The details are below.',
  }
}

type Copy = {
  title: string
  body: string
  action: 'retry' | 'profile' | 'none'
}

/** Calm wording for why getting a job ready did not finish; never a code or raw message. */
export function prepareCopy(code: string | null): Copy {
  switch (code) {
    case 'no_track':
      return {
        title: 'Tell us what you are looking for',
        body: 'We need one kind of role to compare this job with. Add it, then come back.',
        action: 'profile',
      }
    case 'wrong_type':
      return {
        title: 'That kind of work is not set up yet',
        body: 'Add the kind of work this job is, then come back.',
        action: 'profile',
      }
    case 'needs_fixing':
      return {
        title: 'Some lines need your eye first',
        body: 'The documents were written, but some lines need you. Review them below.',
        action: 'none',
      }
    case 'too_many_running':
      return {
        title: 'A few are already being prepared',
        body: 'Wait for the jobs you started to finish getting ready, then try this one.',
        action: 'retry',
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
    case 'interrupted':
      return {
        title: 'That was interrupted',
        body: 'Nothing was lost. Start it again.',
        action: 'retry',
      }
    case 'ai_not_configured':
      return {
        title: 'Writing is not switched on',
        body: 'No model is set up on this machine yet.',
        action: 'none',
      }
    default:
      return {
        title: 'That did not finish',
        body: 'The model did not give a usable answer. Nothing was saved. Try again.',
        action: 'retry',
      }
  }
}

export type Note = {
  key: string
  text: string
  /** The job it is about, when there is one: then the message links to it. */
  jobId?: string
  tone: 'good' | 'ask' | 'bad'
}

/**
 * The notifications for jobs whose preparation just finished: those that were running
 * before and are not running now. The first look at the list only sets the baseline.
 */
export function finishedSince(
  before: ReadonlyMap<string, string>,
  now: readonly PreparationItem[],
): Note[] {
  const out: Note[] = []
  for (const item of now) {
    if (before.get(item.jobId) !== 'running' || item.status === 'running') {
      continue
    }
    const name = `${item.title} at ${item.company}`
    const key = `${item.jobId}:${item.status}:${item.updatedAt}`
    if (item.status === 'ready') {
      out.push({
        key,
        jobId: item.jobId,
        tone: 'good',
        text: `Your application for ${name} is ready to review.`,
      })
    } else if (item.status === 'needs_decision') {
      out.push({
        key,
        jobId: item.jobId,
        tone: 'ask',
        text:
          item.band === 'poor'
            ? `${name} looks like a weak fit. Take a look before we write anything.`
            : `${name} looks like a stretch. Take a look before we write anything.`,
      })
    } else {
      out.push({
        key,
        jobId: item.jobId,
        tone: 'bad',
        text: `We could not finish preparing ${name}. Open it to try again.`,
      })
    }
  }
  return out
}
