import { Link } from '@tanstack/react-router'
import { FREE, POINTS, useCurrency } from '#/components/PassPrices'
import { CVS_IN, eachCv, money, productsIn } from '#/lib/pricing'
import type { Product, ProductId } from '#/lib/pricing'
import { BAND, H2, WRAP } from './Start'

/** The pass most people need, in each currency. */
const PICK: Record<'KES' | 'USD', ProductId> = { KES: 'plus', USD: 'pro30' }

const inShort = (p: Product): string =>
  p.id === 'pro90'
    ? '30 CVs and 60 fit checks every 30 days'
    : `${p.currency === 'KES' ? `${p.days} days, ` : ''}${CVS_IN[p.id]} CVs and cover letters`

/** One pass stands out, the rest are a short list. The full comparison is on /pricing. */
export function Prices() {
  const [currency, setCurrency] = useCurrency()
  const all = productsIn(currency)
  const pick = all.find((p) => p.id === PICK[currency]) ?? all[0]
  const row =
    'grid flex-1 grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-5 gap-y-0.5 border-b border-border-strong px-2 py-5 transition-colors hover:bg-surface-sunken'
  const more = (name: string, price: string, about: string, action: string) => (
    <>
      <span className="font-display text-xl font-semibold text-ink">
        {name}
      </span>
      <span className="text-right font-display text-2xl font-semibold text-ink tabular-nums">
        {price}
      </span>
      <span className="text-[15px] text-muted">{about}</span>
      <span className="text-right text-[15px] font-bold text-accent-strong">
        {action}
      </span>
    </>
  )
  return (
    <section
      id="pricing"
      aria-labelledby="pricing-h"
      className={`${BAND} py-14 md:py-20`}
    >
      <div className={WRAP}>
        <h2 id="pricing-h" className={H2}>
          Pay once, for the weeks you are searching
        </h2>
        <p className="mt-3 max-w-2xl text-lg text-body">
          Start free. When you are ready to apply to more jobs, buy a pass. It
          ends by itself and nothing is charged again.
        </p>
        <div
          role="group"
          aria-label="Show prices in"
          className="my-6 inline-flex rounded-full border border-border-strong p-1"
        >
          {(['KES', 'USD'] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={currency === c}
              onClick={() => setCurrency(c)}
              className={`min-h-10 rounded-full px-4 text-[15px] font-semibold transition-colors ${
                currency === c ? 'bg-ink text-bg' : 'text-muted hover:text-ink'
              }`}
            >
              {c === 'KES' ? 'Kenya shillings' : 'US dollars'}
            </button>
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div className="flex flex-col gap-4 rounded-3xl bg-accent-soft p-6 text-ink sm:p-8">
            <h3 className="text-2xl font-semibold text-accent-soft-ink">
              {pick.label}
            </h3>
            <p className="font-display text-6xl leading-none font-semibold">
              {money(pick.price, currency)}
            </p>
            <p>
              {currency === 'KES' ? `${pick.days} days. ` : ''}
              {eachCv(pick)}
            </p>
            <ul className="flex flex-col gap-3">
              {POINTS[pick.id].points.map((point) => (
                <li key={point} className="flex gap-3">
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
            <Link
              to="/billing"
              search={{ plan: pick.id, currency }}
              className="inline-flex min-h-13 items-center justify-center rounded-full bg-accent-strong px-7 font-bold text-on-fill transition-colors hover:bg-accent-strong-hover"
            >
              {currency === 'KES' ? 'Pay with M-Pesa' : 'Pay by card'}
            </Link>
            <p className="text-[15px]">
              Pay once. It never renews by itself. Prices include taxes
            </p>
          </div>
          <div className="flex flex-col border-t border-border-strong">
            <Link to="/try" className={row}>
              {more(
                FREE.name,
                money(0, currency),
                '1 CV and 2 fit checks a month',
                'Start free',
              )}
            </Link>
            {all
              .filter((p) => p.id !== pick.id)
              .map((p) => (
                <Link
                  key={p.id}
                  to="/billing"
                  search={{ plan: p.id, currency }}
                  className={row}
                >
                  {more(
                    p.label,
                    money(p.price, currency),
                    inShort(p),
                    `Choose ${p.label}`,
                  )}
                </Link>
              ))}
          </div>
        </div>
        <Link
          to="/pricing"
          className="mt-5 inline-flex min-h-11 items-center font-bold text-accent-strong hover:underline"
        >
          Compare everything in each pass
        </Link>
      </div>
    </section>
  )
}
