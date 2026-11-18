import type { Details, FillData, SkipReason } from './types'

export type Answer =
  | { kind: 'value'; value: string; source: string }
  | { kind: 'skip'; reason: SkipReason }

const skip = (reason: SkipReason): Answer => ({ kind: 'skip', reason })
const value = (text: string | null | undefined, source: string): Answer =>
  text ? { kind: 'value', value: text, source } : skip('no_value')

/** Lower-case, no asterisk, no "(optional)", single spaces. */
export function normalise(label: string): string {
  return label
    .toLowerCase()
    .replace(/\(optional\)|[*✱]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** "Samuel Gichu" is Samuel and Gichu; the last word is the surname. Editable by the person. */
export function splitName(name: string | null): {
  first: string | null
  last: string | null
} {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return { first: null, last: null }
  if (parts.length === 1) return { first: parts[0] ?? null, last: null }
  return { first: parts.slice(0, -1).join(' '), last: parts.at(-1) ?? null }
}

const SENSITIVE =
  /\b(gender|race|racial|ethnic|ethnicity|hispanic|latino|veteran|disabilit|disabled|pronoun|sexual orientation|religio|transgender|lgbt|date of birth|age range|marital)/
const CONSENT =
  /\b(consent|i agree|i acknowledge|acknowledg|i have read|privacy|gdpr|ndpa|terms|certify|i understand)/

const yesNo = (answer: 'yes' | 'no' | null | undefined, source: string) =>
  answer ? value(answer === 'yes' ? 'Yes' : 'No', source) : skip('no_value')

/**
 * What to put in the field with this label, or why to leave it empty. `choice` is true for
 * a dropdown or radio, where free text cannot be typed in. Order matters: the first rule
 * that matches decides, and anything not matched is left empty rather than guessed.
 */
export function answerFor(
  label: string,
  data: FillData,
  choice: boolean,
): Answer {
  const text = normalise(label)
  const { first, last } = splitName(data.account.name)
  const d: Partial<Details> = data.details

  if (SENSITIVE.test(text)) return skip('sensitive')
  if (CONSENT.test(text)) return skip('consent')

  if (/^(preferred|nick) ?(first )?name/.test(text)) return skip('unknown')
  if (/^(first|given) name$/.test(text)) return value(first, 'Your name')
  if (/^(last|family) name$|^surname$/.test(text)) {
    return value(last, 'Your name')
  }
  if (/^(full |legal )?name$/.test(text)) {
    return value(data.account.name, 'Your name')
  }
  if (/\be-?mail\b/.test(text)) return value(data.account.email, 'Your email')
  if (/^(phone|mobile|telephone|cell)\b/.test(text)) {
    return value(d.phone, 'Phone')
  }
  if (/^country( of residence)?$/.test(text)) return value(d.country, 'Country')

  if (/linkedin/.test(text)) return value(d.linkedinUrl, 'LinkedIn')
  if (/github/.test(text)) return value(d.githubUrl, 'GitHub')
  if (/\b(website|portfolio|personal site|personal url)\b/.test(text)) {
    return value(d.websiteUrl, 'Website')
  }

  if (
    /authori[sz]ed|legal(ly)? .*work|right to work|eligible to work/.test(text)
  ) {
    // A yes or no cannot be read from a free-text answer about where they can work.
    return choice ? skip('needs_you') : value(d.authorizedToWork, 'Work rights')
  }

  if (/sponsor|visa/.test(text)) return yesNo(d.needsSponsorship, 'Sponsorship')
  if (/relocat/.test(text)) return yesNo(d.willingToRelocate, 'Relocation')
  if (/^(city|town|current city)$/.test(text)) return value(d.city, 'City')
  if (
    /\b(location|where are you (based|located)|current location)\b/.test(text)
  ) {
    const place = [d.city, d.country].filter(Boolean).join(', ')
    return value(place, 'City and country')
  }
  if (/notice/.test(text)) return value(d.noticePeriod, 'Notice period')
  if (/salary|compensation|pay expectation/.test(text)) {
    return value(d.salaryExpectation, 'Salary expectation')
  }
  if (/hear about|how did you (find|hear)|source of/.test(text)) {
    return value(d.howHeard, 'How you heard')
  }

  return skip('unknown')
}
