import { attachTo, openQuestions, fillControls, scanForm } from './common'
import type { Control } from './common'
import type { FillData, FillReport } from '../types'

/** The hosts the extension runs on for Lever. Mirrored in manifest.json. */
export const LEVER_HOSTS = ['jobs.lever.co', 'jobs.eu.lever.co'] as const

export const isLeverHost = (host: string) =>
  (LEVER_HOSTS as readonly string[]).includes(host)

/** Lever's application form is the one on the /apply page. */
export function findForm(doc: Document): HTMLFormElement | null {
  return doc.querySelector<HTMLFormElement>('form#application-form')
}

export const scan = (doc: Document): Control[] => scanForm(findForm(doc), doc)

/**
 * Lever has one "Full name" box, text boxes for links and a few questions, and hidden
 * fields for its captcha and tracking. Checkboxes and radios (pronouns, demographic
 * surveys, marketing consent) are never touched.
 */
export const fillForm = (doc: Document, data: FillData): Promise<FillReport> =>
  fillControls(scan(doc), data)

const box = (doc: Document) =>
  doc.querySelector<HTMLInputElement>('form input[type="file"][name="resume"]')

export const hasResumeBox = (doc: Document) => box(doc) !== null

export const attachFile = (
  doc: Document,
  _field: 'resume' | 'cover_letter',
  file: File,
): boolean => attachTo(doc, box(doc), file)

export const questions = (doc: Document) => openQuestions(scan(doc))
