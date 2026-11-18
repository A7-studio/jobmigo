import * as greenhouse from './adapters/greenhouse'
import * as ashby from './adapters/ashby'
import * as lever from './adapters/lever'
import type { FillData, FillReport, OpenQuestion } from './types'

/** What the panel and resume step need from a supported site. */
export type Site = {
  name: string
  findForm: (doc: Document) => Element | null
  fillForm: (doc: Document, data: FillData) => Promise<FillReport>
  hasResumeBox: (doc: Document) => boolean
  questions: (doc: Document) => OpenQuestion[]
  attachResume: (doc: Document, file: File) => boolean
  /** The address a saved job would have: the posting, not its apply page. */
  jobUrl: (href: string) => string
}

export const GREENHOUSE: Site = {
  name: 'Greenhouse',
  findForm: greenhouse.findForm,
  fillForm: greenhouse.fillForm,
  hasResumeBox: greenhouse.hasResumeBox,
  questions: greenhouse.questions,
  attachResume: (doc, file) => greenhouse.attachFile(doc, 'resume', file),
  jobUrl: (href) => href,
}

export const LEVER: Site = {
  name: 'Lever',
  findForm: lever.findForm,
  fillForm: lever.fillForm,
  hasResumeBox: lever.hasResumeBox,
  questions: lever.questions,
  attachResume: (doc, file) => lever.attachFile(doc, 'resume', file),
  jobUrl: (href) => href.replace(/\/apply\/?(?=[?#]|$)/, ''),
}

export const ASHBY: Site = {
  name: 'Ashby',
  findForm: ashby.findForm,
  fillForm: ashby.fillForm,
  hasResumeBox: ashby.hasResumeBox,
  questions: ashby.questions,
  attachResume: (doc, file) => ashby.attachFile(doc, file),
  jobUrl: (href) => href.replace(/\/application\/?(?=[?#]|$)/, ''),
}

/** The adapter for this page's host, or null when the extension does not know the site. */
export function siteFor(host: string): Site | null {
  if (greenhouse.isGreenhouseHost(host)) return GREENHOUSE
  if (lever.isLeverHost(host)) return LEVER
  if (ashby.isAshbyHost(host)) return ASHBY
  return null
}
