/** Find jobs: one box that takes words or a link, and what is being shown. Fixed rules. */

import { readableLink } from './jobs-view'
import { MAX_ROLES, MAX_ROLE_CHARS } from './setup-view'
import { WORK_MODES } from './tracks-view'
import type { Track, WorkMode } from './tracks-view'

/** The address when what was typed is a link to a posting, or null when it is words. */
export function asLink(typed: string): string | null {
  const text = typed.trim()
  if (text === '' || /\s/.test(text)) return null
  if (/^https?:\/\//i.test(text)) return readableLink(text) ? text : null
  // Pasted without the start: "www.site.com/jobs/1". A word like "node.js" is not a link.
  const link = `https://${text}`
  return /^(www\.|[\w-]+(\.[\w-]+)+\/)/i.test(text) && readableLink(link)
    ? link
    : null
}

const unique = (words: readonly string[]) =>
  words.filter(
    (w, i) => words.findIndex((o) => o.toLowerCase() === w.toLowerCase()) === i,
  )

type Wanted = Pick<Track, 'preferences'>

/** "Senior Accountant and 2 more", from every kind of work. */
export function wantedRoles(tracks: readonly Wanted[]): string {
  const roles = unique(tracks.flatMap((t) => t.preferences.targetRoles))
  if (roles.length <= 2) return roles.join(' and ')
  return `${roles[0]} and ${roles.length - 1} more`
}

/** "Kenya, remote", or "anywhere". Every way of working says nothing, so it is left out. */
export function wantedPlaces(
  tracks: readonly Wanted[],
  country: string,
): string {
  const places = unique(tracks.flatMap((t) => t.preferences.locations))
  if (places.length === 0 && country) places.push(country)
  const modes = new Set(tracks.flatMap((t) => t.preferences.workModes))
  const some = modes.size > 0 && modes.size < WORK_MODES.length
  const how = some
    ? WORK_MODES.filter((m) => modes.has(m.value)).map((m) =>
        m.label.toLowerCase(),
      )
    : []
  return [...places, ...how].join(', ') || 'anywhere'
}

export type Want = { roles: string[]; modes: WorkMode[]; place: string }

export const wantOf = ({ preferences: p }: Wanted): Want => ({
  roles: p.targetRoles,
  modes: p.workModes,
  place: p.locations.join(', '),
})

export type WantCheck =
  { ok: true; change: Record<string, unknown> } | { ok: false; error: string }

/** What to save for the jobs someone wants. A role still being typed counts. */
export function checkWant(want: Want, typed: string, track: Wanted): WantCheck {
  const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()
  const roles = unique([...want.roles, typed].map(tidy).filter(Boolean))
  if (roles.length === 0) {
    return { ok: false, error: 'Say at least one kind of job.' }
  }
  if (roles.length > MAX_ROLES) {
    return { ok: false, error: `Keep it to ${MAX_ROLES} kinds or fewer.` }
  }
  if (roles.some((r) => r.length > MAX_ROLE_CHARS)) {
    return {
      ok: false,
      error: `Keep each one under ${MAX_ROLE_CHARS} characters.`,
    }
  }
  const locations = unique(want.place.split(',').map(tidy).filter(Boolean))
  if (locations.some((l) => l.length > 80)) {
    return { ok: false, error: 'Keep the place under 80 characters.' }
  }
  const said = track.preferences.eligibility
  // "Based in …" was written from the place, so it follows it. Own words are kept.
  const ours = said === null || /^Based in .+\.$/.test(said)
  return {
    ok: true,
    change: {
      targetRoles: roles,
      workModes: want.modes,
      locations,
      ...(ours
        ? {
            eligibility:
              locations.length > 0 ? `Based in ${locations[0]}.` : null,
          }
        : {}),
    },
  }
}
