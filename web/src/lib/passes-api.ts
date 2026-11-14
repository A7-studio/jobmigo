import type { Result } from './profile-api'

export type PassPlan = 'free' | 'week' | 'pro'
export type Person = {
  email: string
  name: string | null
  plan: string
  until: string | null
}

type Deps = { fetchFn?: typeof fetch }
const SAFE_CODE = /^[a-z][a-z_]{0,49}$/

async function read(response: Response): Promise<Result<Person>> {
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return { ok: false, code: 'unexpected', message: 'Unexpected response.' }
  }
  if (response.ok) return { ok: true, data: body as Person }
  const raw = (body as { code?: unknown } | null)?.code
  const code =
    typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
  return { ok: false, code, message: 'Request failed.' }
}

/** Find a person by email and the pass they are on. Staff only. */
export async function lookupPerson(
  email: string,
  deps: Deps = {},
): Promise<Result<Person>> {
  const fetchFn = deps.fetchFn ?? fetch
  try {
    return await read(
      await fetchFn(`/api/admin/passes?email=${encodeURIComponent(email)}`, {
        credentials: 'same-origin',
      }),
    )
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
}

/** Give a pass, or end one with plan "free". A reason is always required. */
export async function grantPass(
  input: { email: string; plan: PassPlan; days: number; reason: string },
  deps: Deps = {},
): Promise<Result<Person>> {
  const fetchFn = deps.fetchFn ?? fetch
  try {
    return await read(
      await fetchFn('/api/admin/passes', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }),
    )
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
}
