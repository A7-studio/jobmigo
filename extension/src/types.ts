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
/** What happened to the resume box. Each is shown to the person in plain words. */
export type ResumeOutcome =
  | { status: 'attached'; filename: string; company: string | null }
  | { status: 'not_saved' } // this job is not one they saved in Jobmigo
  | { status: 'no_cv' } // saved, but no CV made for it yet
  | { status: 'needs_pass' } // downloads are part of a paid pass
  | { status: 'needs_fixing' } // the CV still has statements to fix
  | { status: 'no_box' } // the form has no resume box
  | { status: 'failed' }

export type FillReport = {
  filled: Filled[]
  skipped: Skipped[]
  resume?: ResumeOutcome
}

export const RESUME_TEXT: Record<
  Exclude<ResumeOutcome['status'], 'attached'>,
  string
> = {
  not_saved:
    'Resume: attach your own. Save this job in Jobmigo to get a CV made for it.',
  no_cv: 'Resume: attach your own. Make a CV for this job in Jobmigo first.',
  needs_pass:
    'Resume: attach your own. A pass lets Jobmigo attach the CV it made for this job.',
  needs_fixing:
    'Resume: attach your own. The CV for this job still has statements to fix in Jobmigo.',
  no_box: 'This form has no resume box.',
  failed: 'Resume: the form did not take the file, so attach your own.',
}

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

/** An open-ended question on the form, with a way to put the person's chosen answer in. */
export type OpenQuestion = { label: string; use: (text: string) => void }
