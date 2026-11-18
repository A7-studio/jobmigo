import type { Result } from './profile-api'
import type { Currency, ProductId } from './pricing'

const SAFE_CODE = /^[a-z][a-z_]{0,49}$/

async function post<T>(path: string, body: unknown): Promise<Result<T>> {
  let response: Response
  try {
    response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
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
}

/** Where to send the person to pay for a pass. */
export const startCheckout = (product: ProductId, currency: Currency = 'KES') =>
  post<{ url: string; reference: string }>('/api/billing/checkout', {
    product,
    currency,
  })

export type PaymentStatus =
  'granted' | 'paid' | 'pending' | 'failed' | 'unknown'

/** Ask whether a payment has gone through, and give the pass if it has. */
export const confirmPayment = (reference: string) =>
  post<{ status: PaymentStatus }>('/api/billing/confirm', { reference })
