/**
 * The sign-up kit: the answers every AI training platform asks for, written once and
 * copied into each new sign-up form.
 */

export const KIT_FIELDS = [
  {
    key: 'headline',
    label: 'Headline',
    hint: 'One line, as on LinkedIn.',
    max: 160,
    rows: 1,
  },
  {
    key: 'shortBio',
    label: 'Short bio',
    hint: 'Two or three sentences for "Tell us about yourself".',
    max: 600,
    rows: 3,
  },
  {
    key: 'longBio',
    label: 'Longer bio',
    hint: 'For forms that want a paragraph or more.',
    max: 2000,
    rows: 6,
  },
  {
    key: 'skills',
    label: 'Skills',
    hint: 'Comma separated, strongest first.',
    max: 600,
    rows: 2,
  },
  {
    key: 'yearsExperience',
    label: 'Years of experience',
    hint: 'For example: 7 years.',
    max: 40,
    rows: 1,
  },
  {
    key: 'hourlyRate',
    label: 'Hourly rate',
    hint: 'For example: USD 40 an hour.',
    max: 80,
    rows: 1,
  },
  {
    key: 'availability',
    label: 'Availability',
    hint: 'Hours a week and when you can start.',
    max: 300,
    rows: 2,
  },
  {
    key: 'location',
    label: 'Location and time zone',
    hint: 'For example: Nairobi, Kenya (UTC+3).',
    max: 120,
    rows: 1,
  },
  {
    key: 'education',
    label: 'Education',
    hint: 'Degree, school and year.',
    max: 300,
    rows: 2,
  },
  {
    key: 'languages',
    label: 'Languages',
    hint: 'With your level in each.',
    max: 200,
    rows: 1,
  },
] as const

export type KitKey = (typeof KIT_FIELDS)[number]['key']

/** A question a platform asked that is not one of the fields above. */
export type KitExtra = { question: string; answer: string }

export type Kit = Record<KitKey, string> & { extras: KitExtra[] }

export const MAX_EXTRAS = 20
export const EXTRA_QUESTION_MAX = 200
export const EXTRA_ANSWER_MAX = 2000

export const EMPTY_KIT: Kit = {
  ...(Object.fromEntries(KIT_FIELDS.map((f) => [f.key, ''])) as Record<
    KitKey,
    string
  >),
  extras: [],
}

/** A stored kit with any missing or unknown parts set right, so old rows still read. */
export function kitFrom(stored: unknown): Kit {
  const raw = (stored ?? {}) as Partial<Record<string, unknown>>
  const text = (v: unknown) => (typeof v === 'string' ? v : '')
  const extras = Array.isArray(raw.extras)
    ? (raw.extras as unknown[])
        .map((e) => {
          const x = (e ?? {}) as Partial<Record<string, unknown>>
          return { question: text(x.question), answer: text(x.answer) }
        })
        .slice(0, MAX_EXTRAS)
    : []
  const kit = { ...EMPTY_KIT, extras }
  for (const f of KIT_FIELDS) kit[f.key] = text(raw[f.key])
  return kit
}

/** How many of the main fields have an answer. */
export const filledFields = (kit: Kit): number =>
  KIT_FIELDS.filter((f) => kit[f.key].trim() !== '').length

/** The contact details and links that come from the profile, not the kit. */
export type KitContact = {
  email: string
  phone: string
  linkedinUrl: string
  githubUrl: string
  websiteUrl: string
}

/** Every filled answer as "Label: answer" lines, for pasting into notes or a long form. */
export function kitText(kit: Kit, contact: KitContact): string {
  const lines: string[] = []
  const add = (label: string, value: string) => {
    if (value.trim()) lines.push(`${label}: ${value.trim()}`)
  }
  for (const f of KIT_FIELDS) add(f.label, kit[f.key])
  add('Email', contact.email)
  add('Phone', contact.phone)
  add('LinkedIn', contact.linkedinUrl)
  add('GitHub', contact.githubUrl)
  add('Website', contact.websiteUrl)
  for (const x of kit.extras) {
    if (x.question.trim() && x.answer.trim()) {
      lines.push('', x.question.trim(), x.answer.trim())
    }
  }
  return lines.join('\n')
}
