import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { checkPromo, startCheckout } from '#/lib/billing-api'
import {
  PRODUCTS,
  amountMinor,
  currencyForZone,
  discounted,
  money,
  priceOf,
} from '#/lib/pricing'
import type { Currency, ProductId } from '#/lib/pricing'
import { getUsage, planName } from '#/lib/usage-api'
import { useGuest } from '#/lib/useMe'

const sentence = (code: string) =>
  code === 'billing_not_configured'
    ? 'Payments are not open yet. Please check back soon.'
    : code === 'account_required'
      ? 'Create a free account first.'
      : code === 'promo_invalid'
        ? 'That code does not work. Check it, or pay the full price.'
        : code === 'too_many_requests'
          ? 'Too many tries. Wait a few minutes and try again.'
          : 'We could not start the payment. Nothing was charged. Try again.'

/** Buy a pass: pick how long, pay by M-Pesa or card on Paystack, and come back. */
export function BuyPass() {
  const guest = useGuest()
  const [picked, setPicked] = useState<ProductId | null>(null)
  // Shillings until the device says it is elsewhere; the person can always switch.
  const [currency, setCurrency] = useState<Currency>('KES')
  const [codeOpen, setCodeOpen] = useState(false)
  const [codeText, setCodeText] = useState('')
  const [promo, setPromo] = useState<{
    code: string
    percentOff: number
  } | null>(null)
  useEffect(() => {
    try {
      setCurrency(
        currencyForZone(Intl.DateTimeFormat().resolvedOptions().timeZone),
      )
    } catch {
      // keep shillings
    }
  }, [])
  const usage = useQuery({
    queryKey: ['usage'],
    queryFn: async () => {
      const result = await getUsage()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
    staleTime: 15_000,
  })
  const pay = useMutation({
    mutationFn: async (product: ProductId) => {
      const result = await startCheckout(product, currency, promo?.code)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    onSuccess: (data) => {
      window.location.assign(data.url)
    },
  })
  const check = useMutation({
    mutationFn: async (code: string) => {
      const result = await checkPromo(code)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    onSuccess: (data) => setPromo(data),
  })
  const current = usage.data
  const onPass = current && current.plan !== 'free'

  return (
    <section
      id="plan"
      aria-labelledby="plan-heading"
      className="rounded-2xl border border-border bg-surface p-5"
    >
      <h2 id="plan-heading" className="font-display text-lg font-bold text-ink">
        Your plan
      </h2>
      <p className="mt-1 text-sm text-muted">
        {current ? (
          <>
            You are on the{' '}
            <span className="font-bold text-ink">{planName(current.plan)}</span>
            {onPass && current.until
              ? ` until ${new Date(current.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
              : ''}
            .{' '}
          </>
        ) : null}
        A pass lets you download your CV and letter and gives you a bigger
        allowance. Nothing renews on its own.
      </p>
      {guest === true ? (
        <p className="mt-3 text-sm text-ink">
          Create a free account to buy a pass, so it stays with you.{' '}
          <Link to="/sign-up" className="font-bold underline">
            Create an account
          </Link>
        </p>
      ) : (
        <>
          <div
            role="group"
            aria-label="Pay in"
            className="mt-3 inline-flex rounded-full border border-border-strong p-0.5"
          >
            {(['KES', 'USD'] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={currency === c}
                disabled={pay.isPending}
                onClick={() => setCurrency(c)}
                className={`min-h-9 rounded-full px-4 text-sm font-bold ${
                  currency === c
                    ? 'bg-accent-strong text-on-fill'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {c === 'KES' ? 'Kenya shillings' : 'US dollars'}
              </button>
            ))}
          </div>
          <ul className="mt-3 grid gap-2 sm:grid-cols-3">
            {PRODUCTS.map((product) => (
              <li key={product.id}>
                <button
                  type="button"
                  disabled={pay.isPending}
                  onClick={() => {
                    setPicked(product.id)
                    pay.mutate(product.id)
                  }}
                  className="flex min-h-14 w-full flex-col items-start justify-center rounded-xl border border-border-strong bg-surface px-4 py-2 text-left hover:bg-surface-muted disabled:opacity-70"
                >
                  <span className="text-sm font-bold text-ink">
                    {product.label}
                  </span>
                  <span className="text-sm text-muted">
                    {pay.isPending && picked === product.id ? (
                      'Opening payment…'
                    ) : promo ? (
                      <>
                        <s className="text-faint">
                          {money(priceOf(product, currency), currency)}
                        </s>{' '}
                        <span className="font-bold text-ink">
                          {money(
                            discounted(
                              amountMinor(product, currency),
                              promo.percentOff,
                              currency,
                            ) / 100,
                            currency,
                          )}
                        </span>
                      </>
                    ) : (
                      money(priceOf(product, currency), currency)
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {promo ? (
            <p className="mt-2 text-sm text-ink">
              Code <span className="font-bold">{promo.code}</span>:{' '}
              {promo.percentOff}% off.{' '}
              <button
                type="button"
                onClick={() => {
                  setPromo(null)
                  setCodeText('')
                }}
                className="min-h-9 font-bold text-accent-soft-ink underline"
              >
                Remove
              </button>
            </p>
          ) : codeOpen ? (
            <form
              className="mt-2 flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (codeText.trim()) check.mutate(codeText.trim())
              }}
            >
              <input
                autoFocus
                value={codeText}
                maxLength={24}
                aria-label="Promo code"
                placeholder="Promo code"
                onChange={(e) => setCodeText(e.target.value)}
                className="min-h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm uppercase text-ink"
              />
              <button
                type="submit"
                disabled={check.isPending}
                className="min-h-10 rounded-full border border-border-strong px-4 text-sm font-bold text-ink hover:bg-surface-muted disabled:opacity-70"
              >
                {check.isPending ? 'Checking…' : 'Apply'}
              </button>
              {check.isError ? (
                <p role="alert" className="basis-full text-sm text-bad-ink">
                  {sentence(check.error.message)}
                </p>
              ) : null}
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setCodeOpen(true)}
              className="mt-2 min-h-9 text-sm font-bold text-accent-soft-ink underline"
            >
              Have a promo code?
            </button>
          )}
          <p className="mt-2 text-xs text-faint">
            {currency === 'KES'
              ? 'Pay by M-Pesa or card. '
              : 'Pay by card (M-Pesa works in shillings). '}
            Prices include taxes. Paystack takes the payment, and we never see
            your card or M-Pesa PIN.
          </p>
          {pay.isError ? (
            <p role="alert" className="mt-2 text-sm font-bold text-bad-ink">
              {sentence(pay.error.message)}
            </p>
          ) : null}
        </>
      )}
    </section>
  )
}
