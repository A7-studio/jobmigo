/** What the Jobmigo API sends the extension for filling a form. */
export type Details = {
  phone: string | null
  city: string | null
  country: string | null
  linkedinUrl: string | null
  websiteUrl: string | null
  githubUrl: string | null
  authorizedToWork: string | null
  needsSponsorship: 'yes' | 'no' | null
  willingToRelocate: 'yes' | 'no' | null
  noticePeriod: string | null
  salaryExpectation: string | null
  howHeard: string | null
}

export type FillData = {
  account: { name: string | null; email: string }
  details: Partial<Details>
}

/** Why a field was left empty. Each reason is shown to the person in plain words. */
export type SkipReason =
  | 'no_value' // we know what it is, but they have not given us the answer
  | 'unknown' // we do not recognise the question, so we do not guess
  | 'sensitive' // never filled automatically
  | 'consent' // agreements are the person's own decision
  | 'needs_you' // a choice we cannot make from the saved answers
  | 'has_value' // they already typed something here
  | 'no_match' // the page offered no option that matches
  | 'failed' // the page did not accept the value

export type Filled = { label: string; source: string }
export type Skipped = { label: string; reason: SkipReason }
export type FillReport = { filled: Filled[]; skipped: Skipped[] }

export const SKIP_TEXT: Record<SkipReason, string> = {
  no_value: 'You have not saved an answer for this',
  unknown: 'Jobmigo does not know this question, so it left it for you',
  sensitive: 'Left for you: Jobmigo never fills this kind of question',
  consent: 'Left for you: agreements are your decision',
  needs_you: 'Left for you: it needs your own choice',
  has_value: 'You already typed something here',
  no_match: 'The form had no matching choice',
  failed: 'The form did not accept the value',
}
