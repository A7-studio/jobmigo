/** Pure rules for the daily search: grouping, words, and the settings form. */

import type {
  DiscoverySettings,
  JobType,
  Level,
  Match,
  SourceName,
} from './discovery-api'

/** The free feeds. Google Jobs is separate: it needs a key and uses a monthly allowance. */
export const SOURCES: { name: SourceName; label: string; note: string }[] = [
  { name: 'remotive', label: 'Remotive', note: 'Remote jobs, tech and more' },
  { name: 'remoteok', label: 'Remote OK', note: 'Remote jobs, mostly tech' },
  { name: 'jobicy', label: 'Jobicy', note: 'Remote jobs by role' },
  {
    name: 'himalayas',
    label: 'Himalayas',
    note: 'Remote jobs with time zones',
  },
  {
    name: 'jobgether',
    label: 'Jobgether',
    note: 'Remote jobs open to Kenya and Africa',
  },
  {
    name: 'weworkremotely',
    label: 'We Work Remotely',
    note: 'Remote jobs, many open worldwide',
  },
  {
    name: 'myjobmag',
    label: 'MyJobMag',
    note: 'New jobs in Kenya, all fields',
  },
  {
    name: 'careerpoint',
    label: 'Career Point Kenya',
    note: 'New jobs in Kenya, all fields',
  },
  {
    name: 'reliefweb',
    label: 'ReliefWeb',
    note: 'NGO, UN and development jobs in your country',
  },
]

/** Companies that hire in Kenya or Africa and publish an open job board (checked). */
export const KENYA_BOARDS: { board: string; label: string }[] = [
  { board: 'ashby:m-kopa', label: 'M-KOPA' },
  { board: 'greenhouse:moniepoint', label: 'Moniepoint' },
  { board: 'greenhouse:jumia', label: 'Jumia' },
  { board: 'lever:apolloagriculture', label: 'Apollo Agriculture' },
  { board: 'ashby:andela', label: 'Andela' },
  { board: 'lever:tala', label: 'Tala' },
  { board: 'greenhouse:oneacrefund', label: 'One Acre Fund' },
]

export function fitWords(score: number): string {
  // A score of 0 means the job fits none of your roles: it is only nearby.
  if (score <= 0) return 'Not in your roles'
  if (score >= 70) return 'Strong match'
  if (score >= 50) return 'Good match'
  return 'Possible match'
}

const DAY_MS = 86_400_000

/** "Posted today", "Posted 3 days ago", or null when the feed gave no date. */
export function postedNote(
  postedAt: string | null,
  now: Date = new Date(),
): string | null {
  if (postedAt === null) return null
  const posted = new Date(postedAt).getTime()
  if (Number.isNaN(posted)) return null
  const days = Math.floor((now.getTime() - posted) / DAY_MS)
  if (days <= 0) return 'Posted today'
  if (days === 1) return 'Posted yesterday'
  if (days < 60) return `Posted ${days} days ago`
  return 'Posted a while ago'
}

/** "7:00", "13:00" for the hour select. */
export const hourLabel = (hour: number): string =>
  `${String(hour).padStart(2, '0')}:00`

/** What to tell the person about the Google Jobs allowance. */
export function googleJobsNote(serpapi: {
  available: boolean
  used: number
  limit: number
}): string {
  if (!serpapi.available) {
    return 'Add SERPAPI_API_KEY to .env and restart the engine to use this. It reaches Kenyan and local jobs the remote feeds miss, and finds company boards for your target roles.'
  }
  const left = Math.max(serpapi.limit - serpapi.used, 0)
  return `Reaches Kenyan and local jobs, and finds company boards for your target roles. ${serpapi.used} of ${serpapi.limit} searches used this month, ${left} left.`
}

const LEVELS: { value: Level; label: string }[] = [
  { value: 'entry', label: 'Entry level' },
  { value: 'mid', label: 'Mid level' },
  { value: 'senior', label: 'Senior' },
  { value: 'lead', label: 'Lead or manager' },
]
const JOB_TYPES: { value: JobType; label: string }[] = [
  { value: 'full_time', label: 'Full-time' },
  { value: 'part_time', label: 'Part-time' },
  { value: 'contract', label: 'Contract' },
  { value: 'internship', label: 'Internship' },
]

const labelOf = (
  list: { value: string; label: string }[],
  value: string | null,
): string | null => list.find((o) => o.value === value)?.label ?? null

/**
 * The facts worth a word next to the place: the level only when it is a warning (entry
 * level) or a lead role, and the job type only when it is not full time.
 */
export const factLabels = (m: Pick<Match, 'facts'>): string[] =>
  [
    m.facts.level === 'entry' || m.facts.level === 'lead'
      ? labelOf(LEVELS, m.facts.level)
      : null,
    m.facts.jobType && m.facts.jobType !== 'full_time'
      ? labelOf(JOB_TYPES, m.facts.jobType)
      : null,
  ].filter((v): v is string => v !== null)

/** Where the job is, in one short phrase: the ring, or the posting's own words. */
export const placeText = (m: Match, country = ''): string =>
  reachLabel(m.reach, country) ?? m.location ?? 'Place not stated'

/** Reasons that add to what the place label already says, at most `max`. */
export function cardReasons(m: Match, max = 2): string[] {
  return m.reasons
    .filter((r) => !/, where you are$/.test(r) && !/^In East Africa\b/.test(r))
    .slice(0, max)
}

const whenOf = (m: Match): number => {
  // A date the feed sent that cannot be read counts as "found when we found it".
  const posted = new Date(m.postedAt ?? '').getTime()
  return Number.isNaN(posted) ? new Date(m.foundAt).getTime() || 0 : posted
}

/** Nearest first (where you are, then remote open to you), then best fit, then newest. */
export const sortMatches = (matches: readonly Match[]): Match[] =>
  [...matches].sort(
    (a, b) => a.reach - b.reach || b.score - a.score || whenOf(b) - whenOf(a),
  )

/** How near a job is, in words, or null when that is not clear. */
export function reachLabel(reach: number, country = ''): string | null {
  if (reach === 0) return country ? `In ${country}` : 'Near you'
  if (reach === 1) {
    return country ? `Remote, open to ${country}` : 'Remote, open to you'
  }
  if (reach === 2) return 'Abroad'
  return null
}

/**
 * Other sites' own search pages, opened by the person in their own browser. Jobmigo
 * reads nothing from them. Only the words typed (or none) go in the address.
 */
export function siteSearches(words: string): { label: string; href: string }[] {
  const q = encodeURIComponent(words.trim().slice(0, 80))
  const withWords = (base: string) => (q ? `${base}${q}` : null)
  return [
    {
      label: 'LinkedIn',
      href: `https://www.linkedin.com/jobs/search/?location=Kenya&keywords=${q}`,
    },
    { label: 'Fuzu', href: 'https://www.fuzu.com/kenya' },
    {
      label: 'OpenedCareer',
      href:
        withWords('https://openedcareer.com/jobs?q=') ??
        'https://openedcareer.com/jobs',
    },
    {
      label: 'BrighterMonday',
      href:
        withWords('https://www.brightermonday.co.ke/jobs?q=') ??
        'https://www.brightermonday.co.ke/jobs',
    },
    {
      label: 'MyJobMag',
      href:
        withWords('https://www.myjobmag.co.ke/search/jobs?q=') ??
        'https://www.myjobmag.co.ke/',
    },
  ]
}

export const MAX_TERMS = 8
export const MAX_BOARDS = 20

/** Words or phrases separated by commas or new lines, trimmed and without repeats. */
export function parseList(raw: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of raw.split(/[,\n]/)) {
    const item = part.replace(/\s+/g, ' ').trim()
    const key = item.toLowerCase()
    if (item === '' || seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

/** The switched-off titles after one close title is turned on or off. */
export function setCloseTitle(
  skipped: readonly string[],
  title: string,
  on: boolean,
): string[] {
  const rest = skipped.filter((t) => t.toLowerCase() !== title.toLowerCase())
  return on ? rest : [...rest, title]
}

export const looksFor = (skipped: readonly string[], title: string): boolean =>
  !skipped.some((t) => t.toLowerCase() === title.toLowerCase())

const BOARD = /^(greenhouse|lever|ashby):[a-z0-9][a-z0-9_-]{0,59}$/i

export type SettingsCheck =
  { ok: true; settings: DiscoverySettings } | { ok: false; error: string }

/** The form as typed, checked here so the person hears about a mistake before saving. */
export function checkSettings(
  base: DiscoverySettings,
  terms: string,
  boards: string,
): SettingsCheck {
  const extraTerms = parseList(terms)
  const list = parseList(boards)
  if (extraTerms.length > MAX_TERMS) {
    return { ok: false, error: `Use ${MAX_TERMS} extra words or fewer.` }
  }
  if (extraTerms.some((t) => t.length > 40)) {
    return { ok: false, error: 'Keep each extra word under 40 characters.' }
  }
  if (list.length > MAX_BOARDS) {
    return { ok: false, error: `Use ${MAX_BOARDS} company boards or fewer.` }
  }
  const bad = list.find((b) => !BOARD.test(b))
  if (bad !== undefined) {
    return {
      ok: false,
      error: `“${bad}” is not a board. Write it like greenhouse:stripe, lever:spotify or ashby:ramp.`,
    }
  }
  return {
    ok: true,
    settings: {
      ...base,
      extraTerms,
      boards: list.map((b) => b.toLowerCase()),
    },
  }
}

type Copy = { title: string; body: string }

/** Calm wording for a discovery error code; never shows a code or a raw message. */
export function discoveryCopy(code: string): Copy {
  switch (code) {
    case 'already_running':
      return {
        title: 'A search is already running',
        body: 'Wait for it to finish, then look at the list.',
      }
    case 'already_kept':
      return {
        title: 'That job is already in your jobs',
        body: 'Open it under My jobs.',
      }
    case 'already_exists':
      return {
        title: 'You already saved that job',
        body: 'It is in your Jobs list.',
      }
    case 'limit_reached':
      return {
        title: 'Your job list is full',
        body: 'Remove some jobs you no longer need, then keep this one.',
      }
    case 'validation_failed':
      return {
        title: 'That was not accepted',
        body: 'Check the settings and try again. Nothing was saved.',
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
