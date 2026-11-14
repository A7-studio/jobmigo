/** Pure rules for the first-run questions: what are you looking for, where, for how much. */

import type { Profile } from './profile-view'
import type { WorkMode } from './tracks-view'

export const MAX_ROLES = 10
export const MAX_ROLE_CHARS = 80
export const SETUP_TRACK_NAME = 'My job search'
export const CURRENCIES = ['USD', 'KES', 'EUR', 'GBP'] as const
export type Currency = (typeof CURRENCIES)[number]

const MAX_SALARY = 2_000_000_000

const ROLE_WORD =
  /\b(engineer|developer|designer|manager|lead|analyst|architect|specialist|consultant|scientist|officer|administrator|director|writer|marketer|accountant|recruiter|trainer|coordinator|assistant|programmer|founder)\b/i

/**
 * The short role names in one job title. "Full Stack Engineer - Fintech and Payments"
 * is one role, "Mobile Team Lead - Senior Flutter Engineer" is two. Brackets and what
 * follows a dash that is not a role are dropped. A title with no role word stays whole.
 */
export function shortRoles(title: string): string[] {
  const clean = title
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const parts = clean
    .split(/\s+[-–—|:]\s+|\s*[,/]\s*/)
    .map((p) => p.trim())
    .filter((p) => p !== '')
  const roles = parts.filter((p) => ROLE_WORD.test(p))
  return roles.length > 0 ? roles : clean === '' ? [] : [clean]
}

/** Role titles from your own history, newest first, as one-tap suggestions. */
export function roleSuggestions(profile: Profile | null): string[] {
  if (profile === null) return []
  const seen = new Set<string>()
  const out: string[] = []
  const add = (raw: string) => {
    const role = raw.replace(/\s+/g, ' ').trim()
    if (role === '' || role.length > MAX_ROLE_CHARS) return
    const key = role.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    out.push(role)
  }
  const current = profile.experiences.filter((e) => e.isCurrent)
  const past = profile.experiences.filter((e) => !e.isCurrent)
  for (const e of [...current, ...past]) shortRoles(e.role).forEach(add)
  return out.slice(0, 8)
}

export type SetupForm = {
  roles: string[]
  modes: WorkMode[]
  place: string
  pay: string
  per: 'month' | 'year'
  currency: Currency
}

export const EMPTY_SETUP: SetupForm = {
  roles: [],
  modes: ['remote'],
  place: '',
  pay: '',
  per: 'month',
  currency: 'USD',
}

export type SetupPreferences = {
  targetRoles: string[]
  workModes: WorkMode[]
  locations: string[]
  eligibility: string | null
  salaryFloor: number | null
  currency: string | null
}

export type SetupCheck =
  { ok: true; preferences: SetupPreferences } | { ok: false; error: string }

/** The answers as typed, turned into track preferences, or one plain sentence to fix. */
export function checkSetup(form: SetupForm): SetupCheck {
  const roles = form.roles.map((r) => r.replace(/\s+/g, ' ').trim())
  const unique = roles.filter(
    (r, i) =>
      r !== '' &&
      roles.findIndex((o) => o.toLowerCase() === r.toLowerCase()) === i,
  )
  if (unique.length === 0) {
    return { ok: false, error: 'Add at least one role you are looking for.' }
  }
  if (unique.length > MAX_ROLES) {
    return { ok: false, error: `Keep it to ${MAX_ROLES} roles or fewer.` }
  }
  if (unique.some((r) => r.length > MAX_ROLE_CHARS)) {
    return {
      ok: false,
      error: `Keep each role under ${MAX_ROLE_CHARS} characters.`,
    }
  }
  if (form.modes.length === 0) {
    return { ok: false, error: 'Choose at least one way you would work.' }
  }
  const place = form.place.replace(/\s+/g, ' ').trim()
  if (place.length > 80) {
    return { ok: false, error: 'Keep the place under 80 characters.' }
  }
  let salaryFloor: number | null = null
  const pay = form.pay.replace(/[\s,]/g, '')
  if (pay !== '') {
    if (!/^\d{1,9}$/.test(pay) || Number(pay) <= 0) {
      return { ok: false, error: 'Write the lowest pay as a whole number.' }
    }
    salaryFloor = Number(pay) * (form.per === 'month' ? 12 : 1)
    if (salaryFloor > MAX_SALARY) {
      return { ok: false, error: 'That amount is too large. Check the number.' }
    }
  }
  return {
    ok: true,
    preferences: {
      targetRoles: unique,
      workModes: form.modes,
      locations: place === '' ? [] : [place],
      eligibility: place === '' ? null : `Based in ${place}.`,
      salaryFloor,
      currency: salaryFloor === null ? null : form.currency,
    },
  }
}

/** Setup is for someone who has told us nothing yet: no kind of work has any role. */
export function needsSetup(
  tracks: readonly { preferences: { targetRoles: readonly string[] } }[],
): boolean {
  return tracks.every((t) => t.preferences.targetRoles.length === 0)
}

type Copy = { title: string; body: string }

export function setupCopy(code: string): Copy {
  switch (code) {
    case 'validation_failed':
      return {
        title: 'That was not accepted',
        body: 'Check your answers and try again. Nothing was saved.',
      }
    case 'limit_reached':
      return {
        title: 'You have reached the limit',
        body: 'Remove something you no longer need, then try again.',
      }
    case 'network':
      return {
        title: 'We could not reach Jobmigo',
        body: 'Check your connection and try again. Nothing changed.',
      }
    default:
      return {
        title: 'Something went wrong',
        body: 'Try again in a moment. Nothing was saved.',
      }
  }
}
