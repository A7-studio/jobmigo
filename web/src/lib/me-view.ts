/** What each line on Me says. Fixed rules, no guesses. */

import { FIELDS } from './extension-api'
import type { ApplicationDetails } from './extension-api'
import { progress } from './profile-view'
import type { Profile } from './profile-view'
import { planName } from './usage-api'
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

/** Facts read from the CV that the person has not looked at yet. */
export const toCheck = (profile: Profile): number =>
  progress(profile).unconfirmed

export function answersNote(details: ApplicationDetails): string {
  const filled = FIELDS.filter((key) => details[key]).length
  return `${filled} of ${FIELDS.length}`
}

/** The two that people run out of. The rest is on the pass page. */
const SHOWN = ['tailor', 'evaluate']

export type PassView = {
  name: string
  /** "18 days left", only while a pass runs. */
  big: string | null
  ends: string | null
  left: { label: string; left: number; of: number }[]
  paid: boolean
}

/** What is left on the pass, and how long it runs. */
export function passView(usage: Usage, now = Date.now()): PassView {
  const left = SHOWN.flatMap((workflow) => {
    const item = usage.items.find((i) => i.workflow === workflow)
    if (!item || item.limitWhole <= 0) return []
    return {
      label: item.label.charAt(0).toUpperCase() + item.label.slice(1),
      left: Math.max(0, item.limitWhole - item.usedWhole),
      of: item.limitWhole,
    }
  })
  const name = planName(usage.plan)
  if (usage.plan === 'free' || !usage.until)
    return { name, big: null, ends: null, left, paid: false }
  const until = new Date(usage.until)
  const days = Math.max(0, Math.ceil((until.getTime() - now) / 864e5))
  const day = until.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
  })
  return {
    name,
    big: `${days} ${days === 1 ? 'day' : 'days'} left`,
    ends: `Ends ${day}`,
    left,
    paid: true,
  }
}

/** "AO" for Amina Otieno. */
export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .map((word) => Array.from(word)[0].toUpperCase())
    .join('')
