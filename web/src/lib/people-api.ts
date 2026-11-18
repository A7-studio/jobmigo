import type { Result } from './profile-api'

export type PersonOrder = {
  reference: string
  product: string
  amountMinor: number
  currency: string
  status: string
  createdAt: string
}
export type FoundPerson = {
  id: string
  email: string
  name: string
  verified: boolean
  guest: boolean | null
  joined: string
  orders: PersonOrder[]
}
export type StuckOrder = {
  reference: string
  email: string
  product: string
  amountMinor: number
  currency: string
  paidAt: string | null
}

const SAFE_CODE = /^[a-z][a-z_]{0,49}$/

async function call<T>(
  url: string,
  init: RequestInit = {},
  fetchFn: typeof fetch = fetch,
): Promise<Result<T>> {
  try {
    const response = await fetchFn(url, {
      credentials: 'same-origin',
      ...init,
    })
    const body: unknown = await response.json().catch(() => null)
    if (response.ok) return { ok: true, data: body as T }
    const raw = (body as { code?: unknown } | null)?.code
    const code =
      typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
    return { ok: false, code, message: 'Request failed.' }
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
}

export const searchPeople = (q: string) =>
  call<{ people: FoundPerson[] }>(
    `/api/admin/people?q=${encodeURIComponent(q)}`,
  )

export const stuckOrders = () =>
  call<{ orders: StuckOrder[] }>('/api/admin/orders')

export const retryOrder = (reference: string) =>
  call<{ outcome: string }>('/api/admin/orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ reference }),
  })
