import {
  attachTo,
  openQuestions,
  bestOption,
  fillControls,
  scanForm,
} from './common'
import type { Control } from './common'
import type { FillData, FillReport } from '../types'

export { bestOption }
export type { Control }

/** The hosts the extension runs on for Greenhouse. Mirrored in manifest.json. */
export const GREENHOUSE_HOSTS = [
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'job-boards.eu.greenhouse.io',
] as const

export const isGreenhouseHost = (host: string) =>
  (GREENHOUSE_HOSTS as readonly string[]).includes(host)

export function findForm(doc: Document): HTMLFormElement | null {
  return doc.querySelector<HTMLFormElement>(
    'form#application-form, form#application_form',
  )
}

export const scan = (doc: Document): Control[] => scanForm(findForm(doc), doc)

export const fillForm = (doc: Document, data: FillData): Promise<FillReport> =>
  fillControls(scan(doc), data)

const box = (doc: Document, field: 'resume' | 'cover_letter') =>
  doc.querySelector<HTMLInputElement>(`form input[type="file"]#${field}`)

export const hasResumeBox = (doc: Document) => box(doc, 'resume') !== null

/** Put a file into the form's resume (or cover letter) box. */
export const attachFile = (
  doc: Document,
  field: 'resume' | 'cover_letter',
  file: File,
): boolean => attachTo(doc, box(doc, field), file)

export const questions = (doc: Document) => openQuestions(scan(doc))
