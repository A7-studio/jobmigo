import type { Result } from './profile-api'
import type { TitleResearch } from './title-research-view'

type Deps = { fetchFn?: typeof fetch }

const SAFE_CODE = /^[a-z][a-z_]{0,49}$/

/** One call to our own API. An HTTP error becomes `{ ok: false, code }`; it never throws. */
async function call(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  deps: Deps,
): Promise<Result<TitleResearch>> {
  const fetchFn = deps.fetchFn ?? fetch
  let response: Response
  try {
    response = await fetchFn(path, { credentials: 'same-origin', method })
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return { ok: false, code: 'unexpected', message: 'Unexpected response.' }
  }
  if (response.ok) return { ok: true, data: body as TitleResearch }
  const raw = (body as { code?: unknown } | null)?.code
  const code =
    typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
  return { ok: false, code, message: 'Request failed.' }
}

const track = (id: string) => `/api/tracks/${encodeURIComponent(id)}`

export const getResearch = (trackId: string, deps: Deps = {}) =>
  call(`${track(trackId)}/research`, 'GET', deps)

export const startResearch = (trackId: string, deps: Deps = {}) =>
  call(`${track(trackId)}/research`, 'POST', deps)

export const setPick = (
  trackId: string,
  jobId: string,
  on: boolean,
  deps: Deps = {},
) =>
  call(
    `${track(trackId)}/picks/${encodeURIComponent(jobId)}`,
    on ? 'PUT' : 'DELETE',
    deps,
  )
