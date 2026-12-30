/** What each line on Me says. Fixed rules, no guesses. */

import { FIELDS } from './extension-api'
import type { ApplicationDetails } from './extension-api'
import { progress } from './profile-view'
import type { Profile } from './profile-view'
import type { Usage } from './usage-api'

/** The lines that open on Me itself, as `/me?open=email`. */
export const OPENS = [
  'answers',
  'email',
  'whatsapp',
  'fill',
  'invite',
  'data',
] as const
export type Opens = (typeof OPENS)[number]

/** A guest has no email, WhatsApp, extension or invite link to set. */
const GUEST_OPENS: readonly Opens[] = ['answers', 'data']

/** What the address asks to open, or undefined when it is not there for this person. */
export const opens = (asked: unknown, guest: boolean): Opens | undefined =>
  (guest ? GUEST_OPENS : OPENS).find((o) => o === asked)

/** "3 to check", or "Read or change" when every fact was looked at. */
export function cvNote(profile: Profile): string {
  const { unconfirmed } = progress(profile)
  return unconfirmed > 0 ? `${unconfirmed} to check` : 'Read or change'
}

export function answersNote(details: ApplicationDetails): string {
  const filled = FIELDS.filter((key) => details[key]).length
  return `${filled} of ${FIELDS.length}`
}

/** The CVs left, and how long the pass runs. */
export function passLine(
  usage: Usage,
  now = Date.now(),
): { left: string; note: string } {
  const cvs = usage.items.find((i) => i.workflow === 'tailor')
  const left =
    cvs && cvs.limitWhole > 0
      ? `${Math.max(0, cvs.limitWhole - cvs.usedWhole)} of ${cvs.limitWhole} CVs left`
      : ''
  if (usage.plan === 'free' || !usage.until) return { left, note: 'Free plan' }
  const days = Math.max(0, Math.ceil((Date.parse(usage.until) - now) / 864e5))
  return { left, note: `${days} ${days === 1 ? 'day' : 'days'} left` }
}
