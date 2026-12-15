import type { Result } from './profile-api'

type Deps = { fetchFn?: typeof fetch }

const SAFE_CODE = /^[a-z][a-z_]{0,49}$/

/** Money arrives as decimal strings; counts and tokens as numbers. No text, no user ids. */
export type UsageWorkflow = {
  workflow: string
  calls: number
  cacheHits: number
  rejected: number
  failed: number
  tokensIn: number
  tokensOut: number
  costUsd: string
  unknownCostCalls: number
  avgCostUsd: string | null
}

export type UsageRow = {
  workflow: string
  provider: string
  model: string
  promptVersion: string
  calls: number
  cacheHits: number
  rejected: number
  failed: number
  tokensIn: number
  tokensOut: number
  costUsd: string
  unknownCostCalls: number
  avgCostUsd: string | null
  cacheSavingsUsd: string
}

export type UsageReport = {
  days: number
  since: string
  workflows: UsageWorkflow[]
  rows: UsageRow[]
  totalCostUsd: string
  unknownCostCalls: number
  cacheSavingsUsd: string
  compare: { label: string; configured: boolean; estimateUsd: string | null }
  /** Null until the golden set exists (feature 8d). */
  goldenSet: null
}

/** The AI usage report for staff. A non-staff caller gets `forbidden`. */
export async function getAiUsage(
  days = 30,
  deps: Deps = {},
): Promise<Result<UsageReport>> {
  const fetchFn = deps.fetchFn ?? fetch
  let response: Response
  try {
    response = await fetchFn(
      `/api/admin/ai-usage?days=${encodeURIComponent(String(days))}`,
      { method: 'GET', credentials: 'same-origin' },
    )
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return { ok: false, code: 'unexpected', message: 'Unexpected response.' }
  }
  if (response.ok) return { ok: true, data: body as UsageReport }
  const raw = (body as { code?: unknown } | null)?.code
  const code =
    typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
  return { ok: false, code, message: 'Request failed.' }
}

export type PlanCost = {
  plan: string
  workflows: {
    workflow: string
    allowance: number
    avgTokensIn: number
    avgTokensOut: number
    sampled: boolean
    costUsd: string | null
  }[]
  fullMonthUsd: string | null
}

export type PlanCostReport = {
  days: number
  label: string
  configured: boolean
  plans: PlanCost[]
  people: {
    person: string
    calls: number
    tokensIn: number
    tokensOut: number
    costUsd: string | null
  }[]
  activePeople: number
  avgCallsPerPerson: string | null
  avgCostPerPersonUsd: string | null
}

/** What a full month on each plan costs, for staff. A non-staff caller gets `forbidden`. */
export async function getPlanCost(
  days = 30,
  deps: Deps = {},
): Promise<Result<PlanCostReport>> {
  const fetchFn = deps.fetchFn ?? fetch
  let response: Response
  try {
    response = await fetchFn(
      `/api/admin/plan-cost?days=${encodeURIComponent(String(days))}`,
      { method: 'GET', credentials: 'same-origin' },
    )
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return { ok: false, code: 'unexpected', message: 'Unexpected response.' }
  }
  if (response.ok) return { ok: true, data: body as PlanCostReport }
  const raw = (body as { code?: unknown } | null)?.code
  const code =
    typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
  return { ok: false, code, message: 'Request failed.' }
}

export type SearchBudget = {
  month: string
  limit: number
  googleJobs: number
  siteSearches: number
  used: number
  left: number
}

/** Searches the shared Google key has made this month, for staff. */
export async function getSearchBudget(
  deps: Deps = {},
): Promise<Result<SearchBudget>> {
  const fetchFn = deps.fetchFn ?? fetch
  let response: Response
  try {
    response = await fetchFn('/api/admin/search-budget', {
      method: 'GET',
      credentials: 'same-origin',
    })
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return { ok: false, code: 'unexpected', message: 'Unexpected response.' }
  }
  if (response.ok) return { ok: true, data: body as SearchBudget }
  const raw = (body as { code?: unknown } | null)?.code
  const code =
    typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
  return { ok: false, code, message: 'Request failed.' }
}
