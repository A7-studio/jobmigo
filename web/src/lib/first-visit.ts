/** The first visit: add your CV, check it, say where you can work. Fixed rules. */

import { MAX_ROLES, MAX_ROLE_CHARS, needsSetup } from './setup-view'
import { copyFor, screenFor } from './cv-view'
import type { Copy, CvRow } from './cv-view'
import { progress } from './profile-view'
import type { Profile } from './profile-view'
import type { Track, WorkMode } from './tracks-view'

/** The name the engine gives a CV made from typed words (`cv/typed.py`). */
export const TYPED_FILE = 'My work, in my words.docx'
export const MIN_WORDS = 10
export const MAX_WORDS = 4000

export type Step =
  | { kind: 'add' }
  | { kind: 'read'; cv: CvRow }
  | { kind: 'reading'; cv: CvRow }
  | { kind: 'failed'; cv: CvRow; copy: Copy }
  | { kind: 'loading' }
  | { kind: 'check'; cv: CvRow }
  | { kind: 'where' }
  | { kind: 'done'; cv: CvRow }

/** Where the person is. Leaving and coming back lands on the same question. */
export function stepFor(
  cv: CvRow | null,
  profile: Profile | undefined,
  tracks: readonly Track[] | undefined,
): Step {
  const screen = screenFor(cv)
  switch (screen.kind) {
    case 'empty':
      return { kind: 'add' }
    case 'ready':
      return { kind: 'read', cv: screen.cv }
    case 'parsing':
      return { kind: 'reading', cv: screen.cv }
    case 'failed':
      return { kind: 'failed', cv: screen.cv, copy: failedCopy(screen) }
    case 'parsed':
      if (!profile || !tracks) return { kind: 'loading' }
      if (progress(profile).unconfirmed > 0)
        return { kind: 'check', cv: screen.cv }
      return needsSetup(tracks)
        ? { kind: 'where' }
        : { kind: 'done', cv: screen.cv }
  }
}

/** Someone who typed their work has no file to upload again. */
function failedCopy({ cv, copy }: { cv: CvRow; copy: Copy }): Copy {
  if (cv.filename !== TYPED_FILE || copy.retry) return copy
  const code = cv.parseError ?? ''
  return code === 'no_profile_found'
    ? {
        ...copyFor(code),
        title: 'We need a little more',
        body: 'Say what your job was and where you worked, then what you did there.',
      }
    : copy
}

/** Homes we can guess from the device's clock. Anyone else is asked. */
const HOMES: Record<string, string> = {
  'Africa/Nairobi': 'Nairobi, Kenya',
  'Africa/Kampala': 'Kampala, Uganda',
  'Africa/Dar_es_Salaam': 'Dar es Salaam, Tanzania',
  'Africa/Kigali': 'Kigali, Rwanda',
  'Africa/Addis_Ababa': 'Addis Ababa, Ethiopia',
  'Africa/Lagos': 'Lagos, Nigeria',
  'Africa/Accra': 'Accra, Ghana',
  'Africa/Johannesburg': 'Johannesburg, South Africa',
  'Africa/Cairo': 'Cairo, Egypt',
}
export const homeFor = (zone: string | undefined): string =>
  (zone && HOMES[zone]) || ''

export const PLACES = ['home', 'near', 'abroad'] as const
export type Place = (typeof PLACES)[number]

/** "Kenya" for "Nairobi, Kenya". */
export const countryIn = (home: string): string =>
  home.split(',').at(-1)?.trim() ?? ''

export const placeLabel = (place: Place, home: string): string =>
  place === 'home'
    ? 'From home'
    : place === 'near'
      ? `In ${countryIn(home) || 'my country'}`
      : 'Other countries'

export type Where = {
  roles: string
  home: string
  places: readonly Place[]
  /** Which other countries, separated by commas. */
  abroad: string
}

export type WhereCheck =
  { ok: true; change: Record<string, unknown> } | { ok: false; error: string }

const list = (text: string): string[] => {
  const words = text
    .split(',')
    .map((w) => w.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  return words.filter(
    (w, i) => words.findIndex((o) => o.toLowerCase() === w.toLowerCase()) === i,
  )
}

/** The answers as job search settings, or one plain sentence to fix. */
export function checkWhere(where: Where): WhereCheck {
  const roles = list(where.roles)
  if (roles.length === 0) return no('Say what kind of job you want.')
  if (roles.length > MAX_ROLES) return no(`Keep it to ${MAX_ROLES} jobs.`)
  if (roles.some((r) => r.length > MAX_ROLE_CHARS))
    return no('Keep each job name short.')
  const home = where.home.replace(/\s+/g, ' ').trim()
  if (home === '') return no('Say where you live.')
  if (home.length > 80) return no('Keep the place you live short.')
  const places = new Set(where.places)
  if (places.size === 0) return no('Pick at least one place.')
  const others = places.has('abroad') ? list(where.abroad) : []
  if (places.has('abroad') && others.length === 0)
    return no('Say which other countries.')
  if (others.length > 9 || others.some((o) => o.length > 80))
    return no('Keep it to a few countries, separated by commas.')
  const outside = places.has('near') || places.has('abroad')
  const modes: WorkMode[] = [
    ...(places.has('home') ? (['remote'] as const) : []),
    ...(outside ? (['hybrid', 'onsite'] as const) : []),
  ]
  return {
    ok: true,
    change: {
      targetRoles: roles,
      workModes: modes,
      // Home comes first: it decides which jobs from home are open to them.
      locations:
        places.has('home') || places.has('near') ? [home, ...others] : others,
      eligibility: `Based in ${home}.`,
    },
  }
}

const no = (error: string) => ({ ok: false, error }) as const
