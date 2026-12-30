import type { ApplicationDetails } from './extension-api'
import type { KitContent } from './jobs-api'

/** The longest contact line the engine accepts, in characters. */
export const CONTACT_MAX = 200
const KEY = 'jobmigo.export'
/** Said on the window when the name or contact line changes, so pages redraw. */
export const WHO_CHANGED = 'jobmigo:who'

/** A link as people write it on a CV: no scheme, no `www.`, no trailing slash. */
export function shortLink(url: string | null | undefined): string {
  return (url ?? '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/, '')
}

/**
 * The contact line a CV starts with: email, phone, place, LinkedIn, website, GitHub,
 * from the details the person saved. Parts that would pass the limit are left off.
 */
export function contactLine(
  email: string | null | undefined,
  details: ApplicationDetails | null | undefined,
): string {
  const place = [details?.city, details?.country]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(', ')
  const parts = [
    (email ?? '').trim(),
    (details?.phone ?? '').trim(),
    place,
    shortLink(details?.linkedinUrl),
    shortLink(details?.websiteUrl),
    shortLink(details?.githubUrl),
  ].filter(Boolean)
  let line = ''
  for (const part of parts) {
    const next = line ? `${line} · ${part}` : part
    if (Array.from(next).length > CONTACT_MAX) break
    line = next
  }
  return line
}

export type Remembered = { name?: string; contact?: string }

/** The name and contact line used for the last download on this browser. */
export function remembered(
  storage: Pick<Storage, 'getItem'> | null,
): Remembered {
  try {
    const raw = storage?.getItem(KEY)
    const value: unknown = raw ? JSON.parse(raw) : null
    if (!value || typeof value !== 'object') return {}
    const { name, contact } = value as Record<string, unknown>
    return {
      ...(typeof name === 'string' ? { name } : {}),
      ...(typeof contact === 'string' ? { contact } : {}),
    }
  } catch {
    return {}
  }
}

export function remember(
  storage: Pick<Storage, 'setItem'> | null,
  value: Remembered,
): void {
  try {
    storage?.setItem(KEY, JSON.stringify(value))
    if (typeof window !== 'undefined')
      window.dispatchEvent(new Event(WHO_CHANGED))
  } catch {
    // Private mode or a full store: the next download starts from the profile again.
  }
}

/** What makes a CV look thin, in plain words, before it is downloaded. */
export function thinCv(content: KitContent): string[] {
  if (content.docType !== 'cv') return []
  const notes: string[] = []
  const summary = content.summary.text.trim()
  const sentences = summary
    .split(/[.!?](?:\s|$)/)
    .filter((s) => s.trim()).length
  if (!summary || sentences < 2 || !/[.!?]/.test(summary)) {
    notes.push(
      'The summary is short. Add two or three sentences about what you do and your best result.',
    )
  }
  if (!content.entries.some((e) => e.kind !== 'education')) {
    notes.push(
      'There is no work experience. Write the CV again, or add your jobs to your profile first.',
    )
  }
  if (!content.entries.some((e) => e.kind === 'education')) {
    notes.push('There is no education. Add it to your profile to include it.')
  }
  return notes
}
