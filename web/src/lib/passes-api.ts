import type { Result } from './profile-api'

export type PassPlan = 'free' | 'starter' | 'plus' | 'week' | 'ke_pro' | 'pro'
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

export type PromoRow = {
  id: string
  code: string
  percentOff: number
  maxUses: number | null
  usedCount: number
  expiresAt: string | null
  active: boolean
  note: string
}

async function call<T>(
  method: string,
  body: unknown,
  deps: Deps,
): Promise<Result<T>> {
  const fetchFn = deps.fetchFn ?? fetch
  try {
    const response = await fetchFn('/api/admin/promos', {
      method,
      credentials: 'same-origin',
      ...(body === undefined
        ? {}
        : {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }),
    })
    let data: unknown
    try {
      data = await response.json()
    } catch {
      return { ok: false, code: 'unexpected', message: 'Unexpected response.' }
    }
    if (response.ok) return { ok: true, data: data as T }
    const raw = (data as { code?: unknown } | null)?.code
    const code =
      typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
    return { ok: false, code, message: 'Request failed.' }
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
}

/** Promo codes, newest first. Staff only. */
export const listPromos = (deps: Deps = {}) =>
  call<{ promos: PromoRow[] }>('GET', undefined, deps)

export const createPromo = (
  input: {
    code: string
    percentOff: number
    maxUses: number | null
    days: number | null
    note: string
    reason: string
  },
  deps: Deps = {},
) => call<PromoRow>('POST', input, deps)

export const togglePromo = (
  input: { code: string; active: boolean; reason: string },
  deps: Deps = {},
) => call<PromoRow>('PATCH', input, deps)
