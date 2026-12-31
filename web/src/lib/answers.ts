/** What an application form asks for that the CV does not hold, ready to copy. */

import type { ApplicationDetails } from './extension-api'
import type { KitContent } from './jobs-api'

export type AnswerKey =
  | 'phone'
  | 'linkedinUrl'
  | 'websiteUrl'
  | 'githubUrl'
  | 'noticePeriod'
  | 'salaryExpectation'
  | 'authorizedToWork'

const LABELS: readonly { key: AnswerKey; label: string }[] = [
  { key: 'phone', label: 'Phone' },
  { key: 'noticePeriod', label: 'Can start' },
  { key: 'salaryExpectation', label: 'Expected pay' },
  { key: 'authorizedToWork', label: 'Where you can work' },
  { key: 'linkedinUrl', label: 'LinkedIn' },
  { key: 'websiteUrl', label: 'Website' },
  { key: 'githubUrl', label: 'GitHub' },
]

/** The saved answers, in the order forms tend to ask. Missing ones are left out. */
export const answersFor = (
  details: ApplicationDetails,
): { key: AnswerKey; label: string; value: string }[] =>
  LABELS.flatMap((row) => {
    const value = details[row.key]?.trim()
    return value ? [{ ...row, value }] : []
  })

export type Question = {
  key: AnswerKey
  title: string
  hint: string
  quick: readonly string[]
}

const QUESTIONS: readonly Question[] = [
  {
    key: 'phone',
    title: 'What number can they call?',
    hint: '+254 700 000 000',
    quick: [],
  },
  {
    key: 'noticePeriod',
    title: 'How soon can you start?',
    hint: 'Or type it',
    quick: ['Now', '2 weeks', '30 days'],
  },
  {
    key: 'salaryExpectation',
    title: 'What monthly pay do you want?',
    hint: 'For example: KES 180,000',
    quick: [],
  },
]

/** What to ask before the first application: only what is not saved yet. */
export const questionsFor = (details: ApplicationDetails): Question[] =>
  QUESTIONS.filter((q) => !details[q.key]?.trim())

/** The letter or proposal as plain text, for a form with a box and no upload. */
export function letterText(content: KitContent): string | null {
  if (content.docType !== 'letter' && content.docType !== 'proposal')
    return null
  const text = content.paragraphs
    .map((p) => p.text.trim())
    .filter(Boolean)
    .join('\n\n')
  return text || null
}
