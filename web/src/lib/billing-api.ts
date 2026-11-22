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
export const startCheckout = (
  product: ProductId,
  currency: Currency = 'KES',
  promo?: string,
) =>
  post<{ url: string; reference: string }>('/api/billing/checkout', {
    product,
    currency,
    ...(promo ? { promo } : {}),
  })

/** Whether a promo code works for this person, and how much it takes off. */
export const checkPromo = (code: string) =>
  post<{ code: string; percentOff: number }>('/api/billing/promo', { code })

export type PaymentStatus =
  'granted' | 'paid' | 'pending' | 'failed' | 'unknown'

/** Ask whether a payment has gone through, and give the pass if it has. */
export const confirmPayment = (reference: string) =>
  post<{ status: PaymentStatus }>('/api/billing/confirm', { reference })

export type PaymentRow = {
  reference: string
  product: string
  days: number
  amountMinor: number
  discountMinor: number
  currency: string
  promoCode: string | null
  status: 'granted' | 'paid' | 'pending' | 'failed'
  createdAt: string
  paidAt: string | null
}

/** The person's own payments, newest first. */
export async function listOrders(): Promise<Result<{ orders: PaymentRow[] }>> {
  try {
    const response = await fetch('/api/billing/orders', {
      credentials: 'same-origin',
    })
    if (!response.ok) {
      return { ok: false, code: 'unexpected', message: 'Request failed.' }
    }
    return {
      ok: true,
      data: (await response.json()) as { orders: PaymentRow[] },
    }
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
}
