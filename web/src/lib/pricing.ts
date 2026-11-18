/**
 * What a pass costs and gives. Kenya pays in shillings (M-Pesa or card); everyone else
 * pays in US dollars by card. Prices include taxes.
 */

export type ProductId = 'week' | 'pro30' | 'pro90'
export type Currency = 'KES' | 'USD'

export type Product = {
  id: ProductId
  label: string
  /** The plan the person is on while it lasts. */
  plan: 'week' | 'pro'
  days: number
  kes: number
  usd: number
}

export const PRODUCTS: readonly Product[] = [
  { id: 'week', label: '7 days', plan: 'week', days: 7, kes: 249, usd: 5 },
  { id: 'pro30', label: '30 days', plan: 'pro', days: 30, kes: 699, usd: 12 },
  { id: 'pro90', label: '90 days', plan: 'pro', days: 90, kes: 1699, usd: 29 },
]

export const productById = (id: unknown): Product | undefined =>
  PRODUCTS.find((p) => p.id === id)

export const currencyOf = (value: unknown): Currency | undefined =>
  value === 'KES' || value === 'USD' ? value : undefined

export const priceOf = (product: Product, currency: Currency): number =>
  currency === 'USD' ? product.usd : product.kes

/** Paystack takes the smallest unit: cents, for both shillings and dollars. */
export const amountMinor = (
  product: Product,
  currency: Currency = 'KES',
): number => priceOf(product, currency) * 100

export const kes = (value: number): string =>
  `KES ${value.toLocaleString('en-US')}`

/** An amount in the currency it was paid in. */
export const money = (value: number, currency: string): string =>
  currency === 'USD' ? `$${value.toLocaleString('en-US')}` : kes(value)

/** M-Pesa only works in shillings, so dollar payments are by card alone. */
export const channelsFor = (currency: Currency): ('mobile_money' | 'card')[] =>
  currency === 'KES' ? ['mobile_money', 'card'] : ['card']

/**
 * The currency to offer first. Kenya, and anyone whose country is not known, sees
 * shillings; every other country sees dollars. The person can always switch.
 */
export function currencyForCountry(
  country: string | null | undefined,
): Currency {
  const code = (country ?? '').trim().toUpperCase()
  return code === '' || code === 'KE' ? 'KES' : 'USD'
}

/** The same guess from the device's time zone, for the page that has no server header. */
export function currencyForZone(zone: string | null | undefined): Currency {
  return zone === 'Africa/Nairobi' || !zone ? 'KES' : 'USD'
}
