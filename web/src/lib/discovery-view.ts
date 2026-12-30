/** Pure rules for the daily search: grouping, words, and the settings form. */

import type {
  DiscoveryRun,
  DiscoverySettings,
  JobType,
  Level,
  Match,
  Place,
  ScorePart,
  SourceName,
  WorkMode,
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

const SOURCE_LABELS: Record<string, string> = {
  remotive: 'Remotive',
  remoteok: 'Remote OK',
  jobicy: 'Jobicy',
  himalayas: 'Himalayas',
  serpapi: 'Google Jobs',
  jobgether: 'Jobgether',
  reliefweb: 'ReliefWeb',
  myjobmag: 'MyJobMag',
  careerpoint: 'Career Point Kenya',
  weworkremotely: 'We Work Remotely',
  ashby: 'Ashby',
  greenhouse: 'Greenhouse',
  lever: 'Lever',
}

export const sourceLabel = (source: string): string =>
  SOURCE_LABELS[source] ?? 'A job board'

/** How well a match fits, in words, so a bare number is never the whole story. */
/** The one word a score ring shows: the band, never a percentage. */
export function fitWord(score: number): string {
  return fitWords(score).replace(' match', '')
}

/** The parts of a score, in order, with each one's ceiling and plain name. */
export const SCORE_PARTS: readonly {
  key: ScorePart
  label: string
  max: number
}[] = [
  { key: 'role', label: 'Role', max: 40 },
  { key: 'skills', label: 'Your skills', max: 25 },
  { key: 'place', label: 'Where it is', max: 20 },
  { key: 'level', label: 'Level', max: 10 },
  { key: 'fresh', label: 'Posted recently', max: 5 },
]

/** The parts to show for a match, or none when it was scored before parts existed. */
export function scoreParts(
  m: Pick<Match, 'parts'>,
): { key: ScorePart; label: string; max: number; value: number }[] {
  const parts = m.parts ?? {}
  if (Object.keys(parts).length === 0) return []
  return SCORE_PARTS.map((p) => ({
    ...p,
    value: Math.max(0, Math.min(parts[p.key] ?? 0, p.max)),
  }))
}

export function fitWords(score: number): string {
  // A score of 0 means the job fits none of your roles: it is only nearby.
  if (score <= 0) return 'Not in your roles'
  if (score >= 70) return 'Strong match'
  if (score >= 50) return 'Good match'
  return 'Possible match'
}

const dayKey = (d: Date): string =>
  `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** Matches found today (your own day) first, then the ones you have not decided on yet. */
export function groupByDay(
  matches: readonly Match[],
  now: Date = new Date(),
): { today: Match[]; earlier: Match[] } {
  const today = dayKey(now)
  const out: { today: Match[]; earlier: Match[] } = { today: [], earlier: [] }
  for (const match of matches) {
    const found = new Date(match.foundAt)
    out[dayKey(found) === today ? 'today' : 'earlier'].push(match)
  }
  const best = (a: Match, b: Match) => b.score - a.score
  out.today.sort(best)
  out.earlier.sort(best)
  return out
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

/** What the last run did, in a sentence. */
export function runSummary(run: DiscoveryRun): string {
  if (run.status === 'running') return 'Searching now…'
  if (run.status === 'failed') return 'The last search did not finish.'
  const found =
    run.added === 0
      ? 'no new matches since the last search'
      : `${run.added} new ${run.added === 1 ? 'match' : 'matches'}`
  const out =
    run.filtered > 0 ? ` and ${run.filtered} hidden by your rules` : ''
  return `Checked ${run.fetched} postings: ${found}${out}.`
}

/**
 * What to say about a search that had trouble, or nothing. The trouble itself (which job
 * site, which error) is for the engine's log, never for the screen: a person cannot act
 * on it. Only when nothing at all could be read is there something worth saying.
 */
export function runNote(run: DiscoveryRun): string | null {
  if (run.status === 'failed') return null // runSummary already says it
  if (run.problems.length > 0 && run.fetched === 0) {
    return 'We could not reach the job sites just now. Try the search again in a minute.'
  }
  return null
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

export type FitBand = 'strong' | 'good' | 'possible'

/** The match score as a whole percent from 0 to 100. */
export const strength = (score: number) =>
  Math.max(0, Math.min(100, Math.round(score)))

/** The fit in the same three bands the cards use. */
export function fitBand(score: number): FitBand {
  return score >= 70 ? 'strong' : score >= 50 ? 'good' : 'possible'
}

export type Filters = {
  query: string
  fit: FitBand | 'any'
  source: string
  /** Only jobs posted within this many days; 0 means any. */
  days: 0 | 3 | 7 | 14
  sort: 'foryou' | 'best' | 'newest'
  place: Place | 'any'
  workMode: WorkMode | 'any'
  level: Level | 'any'
  jobType: JobType | 'any'
  /** Only jobs that show a salary. */
  paid: boolean
}

export const NO_FILTERS: Filters = {
  query: '',
  fit: 'any',
  source: 'any',
  days: 0,
  sort: 'foryou',
  place: 'any',
  workMode: 'any',
  level: 'any',
  jobType: 'any',
  paid: false,
}

/** The choices, in words a person uses. */
export const PLACES: { value: Place; label: string }[] = [
  { value: 'kenya', label: 'Kenya' },
  { value: 'east_africa', label: 'East Africa' },
  { value: 'africa', label: 'Africa' },
  { value: 'worldwide', label: 'Remote, anywhere' },
  { value: 'elsewhere', label: 'Other countries' },
]
export const WORK_MODES: { value: WorkMode; label: string }[] = [
  { value: 'remote', label: 'Remote' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'onsite', label: 'On-site' },
]
export const LEVELS: { value: Level; label: string }[] = [
  { value: 'entry', label: 'Entry level' },
  { value: 'mid', label: 'Mid level' },
  { value: 'senior', label: 'Senior' },
  { value: 'lead', label: 'Lead or manager' },
]
export const JOB_TYPES: { value: JobType; label: string }[] = [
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
 * The few facts a card shows. The place is said once, by the ring ("In Kenya"); the
 * level only when it is a warning (entry level) or a lead role; the job type only when
 * it is not full time. Everything else is in the job's own view.
 */
export const factLabels = (m: Match, country = ''): string[] =>
  [
    reachLabel(m.reach, country),
    m.facts.level === 'entry' || m.facts.level === 'lead'
      ? labelOf(LEVELS, m.facts.level)
      : null,
    m.facts.jobType && m.facts.jobType !== 'full_time'
      ? labelOf(JOB_TYPES, m.facts.jobType)
      : null,
  ].filter((v): v is string => v !== null)

/** Every fact the posting gave, for the job's own view. */
export const allFacts = (m: Match): string[] =>
  [
    labelOf(PLACES, m.facts.place),
    labelOf(WORK_MODES, m.facts.workMode),
    labelOf(LEVELS, m.facts.level),
    labelOf(JOB_TYPES, m.facts.jobType),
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

/** The first letter or digit of a company's name, for its round mark. */
export const initial = (company: string): string =>
  (company.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase()

export type RingGroup = { key: string; label: string | null; items: Match[] }

/**
 * The list in rings, nearest first: where you are, remote and open to you, place not
 * stated, then abroad (only present when the person is open to relocating). A ring
 * with nothing in it is left out.
 */
export function ringGroups(
  matches: readonly Match[],
  country = '',
): RingGroup[] {
  const rings: { key: string; reach: number[]; label: string }[] = [
    { key: 'here', reach: [0], label: country ? `In ${country}` : 'Near you' },
    {
      key: 'open',
      reach: [1],
      label: country ? `Remote, open to ${country}` : 'Remote, open to you',
    },
    { key: 'unclear', reach: [3], label: 'Place not stated' },
    { key: 'abroad', reach: [2], label: 'Abroad' },
    { key: 'out', reach: [4], label: 'Not open to you' },
  ]
  return rings
    .map((r) => ({
      key: r.key,
      label: r.label,
      items: matches.filter((m) => r.reach.includes(m.reach)),
    }))
    .filter((g) => g.items.length > 0)
}

/** After a job leaves the list, the one to select: the next, or the last when it was. */
export function nextSelection(
  ids: readonly string[],
  removed: string,
): string | null {
  const at = ids.indexOf(removed)
  const rest = ids.filter((id) => id !== removed)
  if (rest.length === 0) return null
  if (at < 0) return rest[0]
  return rest[Math.min(at, rest.length - 1)]
}

export type ListKey =
  'down' | 'up' | 'keep' | 'skip' | 'open' | 'help' | 'detail' | 'close'

/** What a key press on the list means, or null. Never while typing or with a modifier. */
export function listKey(e: {
  key: string
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  target: EventTarget | null
}): ListKey | null {
  if (e.altKey || e.ctrlKey || e.metaKey) return null
  const el = e.target as {
    tagName?: string
    isContentEditable?: boolean
  } | null
  const tag = el?.tagName?.toUpperCase() ?? ''
  if (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    el?.isContentEditable
  ) {
    return null
  }
  if (e.key === 'Escape') return 'close'
  // Enter on a button or link already presses it.
  if (e.key === 'Enter')
    return tag === 'BUTTON' || tag === 'A' ? null : 'detail'
  switch (e.key) {
    case 'j':
    case 'ArrowDown':
      return 'down'
    case 'k':
    case 'ArrowUp':
      return 'up'
    case 'y':
      return 'keep'
    case 'n':
      return 'skip'
    case 'o':
      return 'open'
    case '?':
      return 'help'
    default:
      return null
  }
}

/** Whether anything narrows the list (the sort order does not). */
export const filtersActive = (f: Filters): boolean =>
  f.query.trim() !== '' ||
  f.fit !== 'any' ||
  f.source !== 'any' ||
  f.days !== 0 ||
  f.place !== 'any' ||
  f.workMode !== 'any' ||
  f.level !== 'any' ||
  f.jobType !== 'any' ||
  f.paid

const DAY = 86_400_000
const whenOf = (m: Match): number => {
  // A date the feed sent that cannot be read counts as "found when we found it".
  const posted = new Date(m.postedAt ?? '').getTime()
  return Number.isNaN(posted) ? new Date(m.foundAt).getTime() || 0 : posted
}

/** The matches that pass every filter. Every word typed must appear somewhere in the card. */
export function filterMatches(
  matches: readonly Match[],
  f: Filters,
  now: Date = new Date(),
): Match[] {
  const words = f.query.toLowerCase().split(/\s+/).filter(Boolean)
  return matches.filter((m) => {
    if (f.fit !== 'any' && fitBand(m.score) !== f.fit) return false
    if (f.source !== 'any' && m.source !== f.source) return false
    if (f.days !== 0 && now.getTime() - whenOf(m) > f.days * DAY) return false
    // A fact the posting did not state never matches a filter for it: the list then
    // holds only jobs that really say so, and the count says how many that is.
    if (f.place !== 'any' && m.facts.place !== f.place) return false
    if (f.workMode !== 'any' && m.facts.workMode !== f.workMode) return false
    if (f.level !== 'any' && m.facts.level !== f.level) return false
    if (f.jobType !== 'any' && m.facts.jobType !== f.jobType) return false
    if (f.paid && !m.salary) return false
    if (words.length === 0) return true
    const text = [m.title, m.company, m.location ?? '', ...m.reasons]
      .join(' ')
      .toLowerCase()
    return words.every((w) => text.includes(w))
  })
}

/**
 * "For you": nearest first (where you are, then remote open to you), newest first
 * within that. "Best match": fit first. "Newest": newest first.
 */
export function sortMatches(
  matches: readonly Match[],
  sort: Filters['sort'],
): Match[] {
  return [...matches].sort((a, b) =>
    sort === 'newest'
      ? whenOf(b) - whenOf(a) || b.score - a.score
      : sort === 'best'
        ? b.score - a.score || whenOf(b) - whenOf(a)
        : a.reach - b.reach || b.score - a.score || whenOf(b) - whenOf(a),
  )
}

/** A score at or above this is a best fit. */
export const BEST_FIT = 70
export const TOP_PICKS = 6

/** Best fits that are near you or open to you, newest first: the row above the list. */
export function topPicks(matches: readonly Match[]): Match[] {
  return [...matches]
    .filter((m) => m.score >= BEST_FIT && m.reach <= 1 && m.state === 'new')
    .sort((a, b) => whenOf(b) - whenOf(a) || b.score - a.score)
    .slice(0, TOP_PICKS)
}

/** How near a job is, in words, or null when that is not clear. */
export function reachLabel(reach: number, country = ''): string | null {
  if (reach === 0) return country ? `In ${country}` : 'Near you'
  if (reach === 1) {
    return country ? `Remote, open to ${country}` : 'Remote, open to you'
  }
  if (reach === 2) return 'Abroad'
  return null
}

export const REACHES: { value: number; label: string }[] = [
  { value: 0, label: 'Near you (Kenya)' },
  { value: 1, label: 'Remote, open to you' },
  { value: 2, label: 'Abroad' },
  { value: 3, label: 'Unclear' },
]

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

/** The sources present in a list, in a steady order, for the source filter. */
export const sourcesIn = (matches: readonly Match[]): string[] =>
  [...new Set(matches.map((m) => m.source))].sort()

export const PAGE_SIZE = 12

export type Page<T> = {
  items: T[]
  page: number
  pages: number
  /** 1-based position of the first and last item shown, 0 when there are none. */
  from: number
  to: number
  total: number
}

/** One page of a list. A page past the end is the last page. */
export function paginate<T>(
  items: readonly T[],
  page: number,
  size: number = PAGE_SIZE,
): Page<T> {
  const pages = Math.max(1, Math.ceil(items.length / size))
  const at = Math.min(Math.max(1, Math.floor(page) || 1), pages)
  const start = (at - 1) * size
  const shown = items.slice(start, start + size)
  return {
    items: shown,
    page: at,
    pages,
    from: shown.length === 0 ? 0 : start + 1,
    to: start + shown.length,
    total: items.length,
  }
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
        body: 'Open it from the Jobs page.',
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
