import type { Result } from './profile-api'

type Deps = { fetchFn?: typeof fetch }

export type SourceName =
  | 'remotive'
  | 'remoteok'
  | 'jobicy'
  | 'himalayas'
  | 'serpapi'
  | 'jobgether'
  | 'reliefweb'
  | 'myjobmag'
  | 'careerpoint'
  | 'weworkremotely'
export type MatchState = 'new' | 'kept' | 'skipped' | 'filtered' | 'listed'

export type DiscoverySettings = {
  enabled: boolean
  runHour: number
  timezone: string
  sources: SourceName[]
  /** Company boards, written `greenhouse:token`, `lever:token` or `ashby:token`. */
  boards: string[]
  extraTerms: string[]
  maxAgeDays: number
  /** Also show jobs abroad that need a move. */
  openToRelocating: boolean
  /** Close job titles the person switched off. */
  skippedTitles: string[]
}

export type DiscoveryRun = {
  id: string
  trigger: 'schedule' | 'manual'
  status: 'running' | 'done' | 'failed'
  startedAt: string
  finishedAt: string | null
  fetched: number
  added: number
  filtered: number
  problems: string[]
}

export type DiscoveryOverview = {
  settings: DiscoverySettings
  lastRun: DiscoveryRun | null
  running: boolean
  counts: Record<MatchState, number>
  /** The country the search is for, or empty when none is named. */
  country: string
  /** Titles close to the person’s roles, switched off or not. */
  closeTitles: string[]
  /** Google Jobs by SerpApi: needs a key on this machine, and has a monthly limit. */
  serpapi: { available: boolean; used: number; limit: number }
}

export type Match = {
  id: string
  trackId: string
  jobId: string | null
  source: string
  company: string
  title: string
  location: string | null
  url: string
  salary: string | null
  postedAt: string | null
  state: MatchState
  score: number
  /** 0 where you are, 1 remote and open to you, 2 Africa, 3 unclear, 4 not open to you. */
  reach: number
  reasons: string[]
  filterReason: string | null
  foundAt: string
  snippet: string
  /** Read from the posting's own words; null when it does not clearly say. */
  facts: MatchFacts
  /** What the score is made of; empty for a job scored before scores had parts. */
  parts?: Partial<Record<ScorePart, number>>
}

export type ScorePart = 'role' | 'skills' | 'place' | 'level' | 'fresh'

export type WorkMode = 'remote' | 'hybrid' | 'onsite'
export type Level = 'entry' | 'mid' | 'senior' | 'lead'
export type JobType = 'full_time' | 'part_time' | 'contract' | 'internship'
export type Place =
  'kenya' | 'east_africa' | 'africa' | 'worldwide' | 'elsewhere'

export type MatchFacts = {
  workMode: WorkMode | null
  level: Level | null
  jobType: JobType | null
  place: Place | null
}

const SAFE_CODE = /^[a-z][a-z_]{0,49}$/

/** One call to our own API. An HTTP error becomes `{ ok: false, code }`; it never throws. */
async function call<T>(
  path: string,
  init: RequestInit,
  deps: Deps,
): Promise<Result<T>> {
  const fetchFn = deps.fetchFn ?? fetch
  let response: Response
  try {
    response = await fetchFn(path, { credentials: 'same-origin', ...init })
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return { ok: false, code: 'unexpected', message: 'Unexpected response.' }
  }
  if (response.ok) return { ok: true, data: body as T }
  const raw = (body as { code?: unknown } | null)?.code
  const code =
    typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
  return { ok: false, code, message: 'Request failed.' }
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

export const getDiscovery = (deps: Deps = {}) =>
  call<DiscoveryOverview>('/api/discovery', { method: 'GET' }, deps)

export const saveDiscoverySettings = (
  settings: DiscoverySettings,
  deps: Deps = {},
) =>
  call<DiscoverySettings>(
    '/api/discovery/settings',
    json('PUT', settings),
    deps,
  )

export const runDiscovery = (deps: Deps = {}) =>
  call<DiscoveryRun>('/api/discovery/run', { method: 'POST' }, deps)

export const listMatches = (state: MatchState = 'new', deps: Deps = {}) =>
  call<Match[]>(
    `/api/discovery/matches?state=${state}`,
    { method: 'GET' },
    deps,
  )

export type BrowseQuery = {
  q?: string
  reach?: number
  source?: string
  days?: number
  workMode?: string
  level?: string
  jobType?: string
  fit?: string
  sort?: 'foryou' | 'fit' | 'newest'
  page?: number
  size?: number
  /** Also the jobs nearby that fit none of your roles. */
  others?: boolean
  place?: string
  /** Only jobs that show a salary. */
  paid?: boolean
}

export type BrowseResult = {
  items: Match[]
  total: number
  page: number
  pages: number
  /** How many jobs nearby fit none of your roles: left out unless asked for. */
  others: number
}

/** The address for a browse request: only the filters that are set. */
export function browsePath(query: BrowseQuery): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query) as [
    string,
    string | number | boolean | undefined,
  ][]) {
    // 0 is a real choice for `reach` (where you are) and means "any" for `days`.
    if (value === undefined || value === '' || value === false) continue
    if (key === 'days' && value === 0) continue
    params.set(key, String(value))
  }
  const text = params.toString()
  return `/api/discovery/browse${text ? `?${text}` : ''}`
}

export const browseJobs = (query: BrowseQuery, deps: Deps = {}) =>
  call<BrowseResult>(browsePath(query), { method: 'GET' }, deps)

export const decideMatch = (
  id: string,
  state: 'new' | 'kept' | 'skipped',
  deps: Deps = {},
) =>
  call<Match>(
    `/api/discovery/matches/${encodeURIComponent(id)}`,
    json('PATCH', { state }),
    deps,
  )
