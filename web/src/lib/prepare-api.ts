import type { Result } from './profile-api'

type Deps = { fetchFn?: typeof fetch }

export type PrepareStatus =
  'running' | 'ready' | 'needs_decision' | 'needs_profile' | 'failed'
export type PrepareStep = 'fit' | 'kit' | 'done'

/** Where getting one job ready stands. */
export type Preparation = {
  jobId: string
  trackId: string
  status: PrepareStatus
  step: PrepareStep
  band: string | null
  code: string | null
}

export type PreparationItem = Preparation & {
  title: string
  company: string
  /** Statements to fix before the documents can be downloaded. */
  toFix: number
  updatedAt: string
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

export const startPreparation = (
  jobId: string,
  options: { trackId?: string; anyway?: boolean } = {},
  deps: Deps = {},
) =>
  call<Preparation>(
    `/api/jobs/${encodeURIComponent(jobId)}/prepare`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(options),
    },
    deps,
  )

/** The preparation of a job, or null when it has never been started. */
export const getPreparation = (jobId: string, deps: Deps = {}) =>
  call<Preparation | null>(
    `/api/jobs/${encodeURIComponent(jobId)}/preparation`,
    { method: 'GET' },
    deps,
  )

export const listPreparations = (deps: Deps = {}) =>
  call<PreparationItem[]>('/api/preparations', { method: 'GET' }, deps)
