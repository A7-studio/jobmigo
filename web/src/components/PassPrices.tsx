import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { currencyForZone, money, productById, productsIn } from '#/lib/pricing'
import type { Currency, Product, ProductId } from '#/lib/pricing'

type Tier = {
  name: string
  product?: Product
  free?: boolean
  badge?: string
  points: string[]
}

// The allowances match what each plan really gives (see the engine's plan limits).
export const FREE: Tier = {
  name: 'Free',
  free: true,
  points: [
    'A daily list of jobs that match you',
    '2 fit checks a month',
    'One CV and cover letter a month, to download',
    'Track every application',
  ],
}

export const POINTS: Record<
  Product['id'],
  { badge?: string; points: string[] }
> = {
  starter: {
    points: [
      'A daily list of jobs that match you',
      '5 fit checks',
      '2 CVs and cover letters, to download',
      '2 messages to people at the company',
    ],
  },
  plus: {
    badge: 'Recommended',
    points: [
      'A daily list of jobs that match you',
      '15 fit checks',
      '6 CVs and cover letters, to download',
      '5 messages to people at the company',
    ],
  },
  kepro: {
    points: [
      '30 fit checks',
      '15 CVs and cover letters, to download',
      '15 messages to people at the company',
      'Job study: what the jobs you want keep asking for',
    ],
  },
  week: {
    points: [
      'A daily list of jobs that match you',
      '20 fit checks',
      '10 CVs and cover letters, to download',
      '6 messages to people at the company',
    ],
  },
  pro30: {
    badge: 'Most popular',
    points: [
      'A daily list of jobs that match you',
      '60 fit checks',
      '30 CVs and cover letters',
      '20 messages to people at the company',
    ],
  },
  pro90: {
    points: [
      'The same allowance as 30 days',
      'The allowance renews every 30 days',
      '60 fit checks and 30 CVs a month',
      '20 messages a month to people at the company',
    ],
  },
}

/** Shillings first, then what fits the device's place. Anyone can switch. */
export function useCurrency() {
  const [currency, setCurrency] = useState<Currency>('KES')
  useEffect(() => {
    try {
      setCurrency(
        currencyForZone(Intl.DateTimeFormat().resolvedOptions().timeZone),
      )
    } catch {
      // keep shillings
    }
  }, [])
  return [currency, setCurrency] as const
}

/** About what one day of a pass costs, rounded the way the currency is written. */
function perDay(product: Product): string {
  const day = product.price / product.days
  return product.currency === 'USD'
    ? `About $${day.toFixed(2)} a day`
    : `About ${money(Math.round(day), product.currency)} a day`
}

/** What the longest pass saves against buying the 30-day pass three times. */
function savings(): string {
  const mid = productById('pro30')
  const long = productById('pro90')
  if (!mid || !long) return ''
  const saved = mid.price * 3 - long.price
  return saved > 0 ? `. Saves $${saved}` : ''
}

/**
 * The free plan and the passes sold in the chosen currency. Shillings show first in
 * Kenya or when the device's place is unknown; anyone can switch. The note under the
 * prices says how each currency is paid.
 */
export function PassPrices({
  id = 'pass-prices',
  currency: shown,
  onCurrency,
  action = publicAction,
  price,
  picked,
  disabled = false,
}: {
  id?: string
  /** Set with `onCurrency` when the page owns the currency (the billing page). */
  currency?: Currency
  onCurrency?: (currency: Currency) => void
  /** What each card offers: a link to start, or a pay button. */
  action?: (product: Product | null, currency: Currency) => ReactNode
  /** Replaces a pass's price, for example with a promo code applied. */
  price?: (product: Product, currency: Currency) => ReactNode
  /** The pass the person came to buy, drawn out. */
  picked?: ProductId
  disabled?: boolean
}) {
  const [own, setOwn] = useCurrency()
  const currency = shown ?? own
  const setCurrency = onCurrency ?? setOwn

  const tiers: (Tier & { price: string; note: string })[] = [
    {
      ...FREE,
      price: money(0, currency),
      note: 'No card, no account to start',
    },
    ...productsIn(currency).map((p) => ({
      name: p.label,
      product: p,
      ...POINTS[p.id],
      price: money(p.price, p.currency),
      note: perDay(p) + (p.id === 'pro90' ? savings() : ''),
    })),
  ]

  return (
    <div className="flex flex-col gap-4">
      <div
        role="group"
        aria-label="Show prices in"
        className="inline-flex self-start rounded-full border border-border-strong p-0.5"
      >
        {(['KES', 'USD'] as const).map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={currency === c}
            disabled={disabled}
            onClick={() => setCurrency(c)}
            className={`min-h-10 rounded-full px-4 text-sm font-bold ${
              currency === c
                ? 'bg-accent-strong text-on-fill'
                : 'text-muted hover:text-ink'
            }`}
          >
            {c === 'KES' ? 'Kenya shillings' : 'US dollars'}
          </button>
        ))}
      </div>
      <ul id={id} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiers.map((tier) => (
          <li
            key={tier.name}
            className={`flex flex-col gap-3 rounded-xl border bg-surface p-5 ${
              (picked ? tier.product?.id === picked : tier.badge)
                ? 'border-accent-strong shadow-md'
                : 'border-border'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-semibold">{tier.name}</h3>
              {tier.badge ? (
                <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold text-accent-soft-ink">
                  {tier.badge}
                </span>
              ) : null}
            </div>
            <p className="font-display text-3xl font-bold text-ink">
              {tier.product && price
                ? price(tier.product, currency)
                : tier.price}
            </p>
            <p className="text-sm text-muted">{tier.note}</p>
            <ul className="flex flex-col gap-1.5 text-sm text-body">
              {tier.points.map((point) => (
                <li key={point} className="flex gap-2">
                  <span
                    aria-hidden="true"
                    className="font-bold text-accent-strong"
                  >
                    ✓
                  </span>
                  {point}
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-1">
              {action(tier.product ?? null, currency)}
            </div>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        {currency === 'KES'
          ? 'Each pass lasts 30 days. Pay by M-Pesa or other mobile money. '
          : 'Pay by card. '}
        Prices include taxes. Nothing renews on its own.
      </p>
    </div>
  )
}

const CARD_LINK =
  'inline-flex min-h-11 w-full items-center justify-center rounded-full px-5 font-bold'

/** On public pages: start free, or go to the billing page with the pass chosen. */
function publicAction(product: Product | null, currency: Currency): ReactNode {
  if (!product) {
    return (
      <Link
        to="/try"
        className={`${CARD_LINK} border border-border-strong text-ink hover:bg-surface-muted`}
      >
        Start free
      </Link>
    )
  }
  return (
    <Link
      to="/billing"
      search={{ plan: product.id, currency }}
      className={`${CARD_LINK} bg-accent-strong text-on-fill hover:bg-accent-strong-hover`}
    >
      Get {product.label}
    </Link>
  )
}
