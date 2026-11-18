import { call, json } from './profile-api'
import type { Deps } from './profile-api'

/** What an application form asks for that a CV does not hold. Every field is optional. */
export type ApplicationDetails = {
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

export type ConnectedBrowser = {
  id: string
  label: string
  createdAt: string
  lastUsedAt: string | null
}

export const getDetails = (deps: Deps = {}) =>
  call<ApplicationDetails>('/api/profile/details', { method: 'GET' }, deps)

export const putDetails = (details: ApplicationDetails, deps: Deps = {}) =>
  call<ApplicationDetails>('/api/profile/details', json('PUT', details), deps)

export const makePairingCode = (deps: Deps = {}) =>
  call<{ code: string; expiresAt: string }>(
    '/api/extension/pairing',
    { method: 'POST' },
    deps,
  )

export const getBrowsers = (deps: Deps = {}) =>
  call<{ browsers: ConnectedBrowser[] }>(
    '/api/extension/tokens',
    { method: 'GET' },
    deps,
  )

export const disconnectBrowser = (id: string, deps: Deps = {}) =>
  call<undefined>(`/api/extension/tokens/${id}`, { method: 'DELETE' }, deps)

/** The form's text boxes hold strings; an empty one means "not given". */
export type DetailsForm = Record<keyof ApplicationDetails, string>

export const FIELDS = [
  'phone',
  'city',
  'country',
  'linkedinUrl',
  'websiteUrl',
  'githubUrl',
  'authorizedToWork',
  'needsSponsorship',
  'willingToRelocate',
  'noticePeriod',
  'salaryExpectation',
  'howHeard',
] as const satisfies readonly (keyof ApplicationDetails)[]

export function toForm(details: ApplicationDetails): DetailsForm {
  return Object.fromEntries(
    FIELDS.map((key) => [key, details[key] ?? '']),
  ) as DetailsForm
}

export function fromForm(form: DetailsForm): ApplicationDetails {
  return Object.fromEntries(
    FIELDS.map((key) => [key, form[key].trim() || null]),
  ) as ApplicationDetails
}

/** The message for one failed save; the server never echoes what was typed. */
export const SAVE_PROBLEM =
  'Some details are not valid. Phone numbers use digits, and links start with https://.'

/** How many of the details a person has filled in, out of all of them. */
export const filledCount = (details: ApplicationDetails): number =>
  FIELDS.filter((key) => details[key]).length
