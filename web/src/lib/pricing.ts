/** What a pass costs and gives. Prices are in Kenyan shillings and include taxes. */

export type ProductId = 'week' | 'pro30' | 'pro90'

export type Product = {
  id: ProductId
  label: string
  /** The plan the person is on while it lasts. */
  plan: 'week' | 'pro'
  days: number
  kes: number
}

export const PRODUCTS: readonly Product[] = [
  { id: 'week', label: '7 days', plan: 'week', days: 7, kes: 249 },
  { id: 'pro30', label: '30 days', plan: 'pro', days: 30, kes: 699 },
  { id: 'pro90', label: '90 days', plan: 'pro', days: 90, kes: 1699 },
]

export const productById = (id: unknown): Product | undefined =>
  PRODUCTS.find((p) => p.id === id)

/** Paystack takes the smallest unit: for shillings, cents. */
export const amountMinor = (product: Product): number => product.kes * 100

export const kes = (value: number): string =>
  `KES ${value.toLocaleString('en-US')}`
