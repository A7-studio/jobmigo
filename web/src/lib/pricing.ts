/**
 * What a pass costs and gives. Kenya pays in shillings by mobile money; everyone else
 * pays in US dollars by card. Each pass has one currency. Prices include taxes.
 * The engine's limits and day values (`engine/src/engine/quota.py`) follow this list.
 */

export type ProductId =
  'starter' | 'plus' | 'kepro' | 'week' | 'pro30' | 'pro90'
export type Currency = 'KES' | 'USD'
export type PaidPlan = 'starter' | 'plus' | 'week' | 'ke_pro' | 'pro'

export type Product = {
  id: ProductId
  label: string
  /** The plan the person is on while it lasts. */
  plan: PaidPlan
  days: number
  currency: Currency
  price: number
}

const kenya = (
  id: ProductId,
  label: string,
  plan: PaidPlan,
  price: number,
): Product => ({ id, label, plan, days: 30, currency: 'KES', price })

const dollars = (
  id: ProductId,
  label: string,
  plan: PaidPlan,
  days: number,
  price: number,
): Product => ({ id, label, plan, days, currency: 'USD', price })

export const PRODUCTS: readonly Product[] = [
  kenya('starter', 'Starter', 'starter', 149),
  kenya('plus', 'Plus', 'plus', 349),
  kenya('kepro', 'Pro', 'ke_pro', 699),
  dollars('week', '7 days', 'week', 7, 5),
  dollars('pro30', '30 days', 'pro', 30, 12),
  dollars('pro90', '90 days', 'pro', 90, 49),
]

export const productById = (id: unknown): Product | undefined =>
  PRODUCTS.find((p) => p.id === id)

export const productsIn = (currency: Currency): Product[] =>
  PRODUCTS.filter((p) => p.currency === currency)

/** Smallest to largest, as the engine ranks them. */
const PLAN_ORDER = ['free', 'starter', 'plus', 'week', 'ke_pro', 'pro']

/**
 * Whether this pass is smaller than the plan the person is on, so it can only be bought
 * after that one ends. One pass runs at a time.
 */
export const isSmaller = (product: Product, currentPlan: string): boolean =>
  PLAN_ORDER.indexOf(product.plan) < PLAN_ORDER.indexOf(currentPlan)

export const currencyOf = (value: unknown): Currency | undefined =>
  value === 'KES' || value === 'USD' ? value : undefined

/** Paystack takes the smallest unit: cents, for both shillings and dollars. */
export const amountMinor = (product: Product): number => product.price * 100

/**
 * The price after a share is taken off, in the smallest unit. Shillings round down to a
 * whole shilling and dollars to a cent, so the price reads cleanly and the person never
 * gets less off than the code says.
 */
export function discounted(
  fullMinor: number,
  percentOff: number,
  currency: Currency,
): number {
  const after = (fullMinor * (100 - percentOff)) / 100
  return currency === 'KES' ? Math.floor(after / 100) * 100 : Math.floor(after)
}

export const kes = (value: number): string =>
  `KES ${value.toLocaleString('en-US')}`

/** An amount in the currency it was paid in. */
export const money = (value: number, currency: string): string =>
  currency === 'USD'
    ? `$${value.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2 })}`
    : kes(value)

/**
 * Shilling prices are paid by mobile money (M-Pesa), which people outside Kenya do not
 * hold, so they cannot buy at them. Dollar payments are by card.
 */
export const channelsFor = (currency: Currency): ('mobile_money' | 'card')[] =>
  currency === 'KES' ? ['mobile_money'] : ['card']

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

/** CVs a pass gives while it lasts, as in the engine's limits. 90 days is 3 months of 30. */
export const CVS_IN: Record<ProductId, number> = {
  starter: 2,
  plus: 6,
  kepro: 15,
  week: 10,
  pro30: 30,
  pro90: 90,
}

/** "About KES 58 for each CV": what one CV costs when the whole pass is used. */
export function eachCv(product: Product): string {
  const each = product.price / CVS_IN[product.id]
  return product.currency === 'USD'
    ? `About $${each.toFixed(2)} for each CV`
    : `About ${kes(Math.round(each))} for each CV`
}
