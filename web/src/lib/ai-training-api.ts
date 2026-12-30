import type { Entry, EntryInput } from './ai-training'
import type { ImportRow } from './ai-training-import'
import type { Result } from './profile-api'

type Deps = { fetchFn?: typeof fetch }

const PATH = '/api/admin/ai-training'
const SAFE_CODE = /^[a-z][a-z_]{0,49}$/

export async function call<T>(
  url: string,
  method: string,
  body: unknown,
  deps: Deps,
): Promise<Result<T>> {
  const fetchFn = deps.fetchFn ?? fetch
  try {
    const response = await fetchFn(url, {
      method,
      credentials: 'same-origin',
      ...(body === undefined
        ? {}
        : {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }),
    })
    if (response.status === 204) return { ok: true, data: undefined as T }
    const data: unknown = await response.json().catch(() => null)
    if (response.ok && data !== null) return { ok: true, data: data as T }
    const raw = (data as { code?: unknown } | null)?.code
    const code =
      typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
    return { ok: false, code, message: 'Request failed.' }
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
}

export const listEntries = (deps: Deps = {}) =>
  call<{ entries: Entry[] }>(PATH, 'GET', undefined, deps)

/** Add an entry, or replace the one with this `id`. */
export const saveEntry = (
  input: EntryInput & { id?: string },
  deps: Deps = {},
) => call<{ id: string }>(PATH, input.id ? 'PUT' : 'POST', input, deps)

export const removeEntry = (id: string, deps: Deps = {}) =>
  call<undefined>(
    `${PATH}?id=${encodeURIComponent(id)}`,
    'DELETE',
    undefined,
    deps,
  )

export type ImportResult = { added: number; tiered: number; skipped: number }

/** Add many platforms at once; names already tracked are not added twice. */
export const importEntries = (rows: ImportRow[], deps: Deps = {}) =>
  call<ImportResult>('/api/admin/ai-training-import', 'POST', { rows }, deps)
