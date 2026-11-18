import { answerFor } from '../answers'
import { fillControls, attachTo, openQuestions, scanForm } from './common'
import type { Control } from './common'
import type { FillData, FillReport } from '../types'

/** The host the extension runs on for Ashby. Mirrored in manifest.json. */
export const ASHBY_HOSTS = ['jobs.ashbyhq.com'] as const

export const isAshbyHost = (host: string) =>
  (ASHBY_HOSTS as readonly string[]).includes(host)

/** Ashby draws its application as a React block, not a <form> element. */
export function findForm(doc: Document): Element | null {
  return doc.querySelector('.ashby-application-form-container')
}

export const scan = (doc: Document): Control[] => scanForm(findForm(doc), doc)

const YES_NO = '.ashby-application-form-input-yesno'
const TITLE = '.ashby-application-form-question-title'

/**
 * Yes/no questions are two buttons, not an input. Press the one the saved details answer,
 * and only for a plain yes or no: anything else stays for the person. The buttons are
 * never the form's submit; Ashby's real submit button is not touched.
 */
function fillYesNo(doc: Document, data: FillData, report: FillReport): void {
  const root = findForm(doc)
  if (!root) return
  for (const group of Array.from(root.querySelectorAll(YES_NO))) {
    const entry = group.closest('.ashby-application-form-field-entry')
    const label = entry?.querySelector(TITLE)?.textContent?.trim() ?? ''
    if (!label) continue
    const answer = answerFor(label, data, true)
    if (answer.kind === 'skip') {
      report.skipped.push({ label, reason: answer.reason })
      continue
    }
    const wanted = answer.value.toLowerCase()
    if (wanted !== 'yes' && wanted !== 'no') {
      report.skipped.push({ label, reason: 'needs_you' })
      continue
    }
    const buttons = Array.from(
      group.querySelectorAll<HTMLButtonElement>('button[data-option]'),
    )
    if (buttons.some((b) => b.getAttribute('aria-pressed') === 'true')) {
      report.skipped.push({ label, reason: 'has_value' })
      continue
    }
    const target = buttons.find((b) => b.dataset.option === wanted)
    if (!target) {
      report.skipped.push({ label, reason: 'no_match' })
      continue
    }
    target.click()
    report.filled.push({ label, source: answer.source })
  }
}

export async function fillForm(
  doc: Document,
  data: FillData,
): Promise<FillReport> {
  const report = await fillControls(scan(doc), data)
  fillYesNo(doc, data, report)
  return report
}

const box = (doc: Document) =>
  doc.querySelector<HTMLInputElement>(
    '.ashby-application-form-container input[type="file"]#_systemfield_resume',
  )

export const hasResumeBox = (doc: Document) => box(doc) !== null

export const attachFile = (doc: Document, file: File): boolean =>
  attachTo(doc, box(doc), file)

export const questions = (doc: Document) => openQuestions(scan(doc))
