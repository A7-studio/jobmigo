import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { PassPrices } from '#/components/PassPrices'
import { Spinner } from '#/components/Spinner'
import { UsageCard } from '#/components/UsageCard'
import { checkPromo, listOrders, startCheckout } from '#/lib/billing-api'
import type { PaymentRow } from '#/lib/billing-api'
import {
  amountMinor,
  currencyForZone,
  currencyOf,
  discounted,
  isSmaller,
  money,
  productById,
} from '#/lib/pricing'
import type { Currency, Product, ProductId } from '#/lib/pricing'
import { getUsage, planName } from '#/lib/usage-api'

export const Route = createFileRoute('/_app/billing/')({
  head: () => ({ meta: [{ title: 'Plan and billing | Jobmigo' }] }),
  validateSearch: (
    search: Record<string, unknown>,
  ): { plan?: ProductId; currency?: Currency } => ({
    ...(productById(search.plan) ? { plan: search.plan as ProductId } : {}),
    ...(currencyOf(search.currency)
      ? { currency: search.currency as Currency }
      : {}),
  }),
  component: Billing,
})

const CARD = 'rounded-2xl border border-border bg-surface p-5'
const PAY_BUTTON =
  'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-70'

const sentence = (code: string) =>
  code === 'pass_running'
    ? 'You can buy this when your current pass ends. Nothing was charged.'
    : code === 'billing_not_configured'
      ? 'Payments are not open yet. Please check back soon.'
      : code === 'account_required'
        ? 'Create a free account first.'
        : code === 'promo_invalid'
          ? 'That code does not work. Check it, or pay the full price.'
          : code === 'too_many_requests'
            ? 'Too many tries. Wait a few minutes and try again.'
            : 'We could not start the payment. Nothing was charged. Try again.'

const STATUS: Record<PaymentRow['status'], { label: string; tone: string }> = {
  granted: { label: 'Paid', tone: 'bg-good-bg text-good-ink' },
  paid: { label: 'Paid, switching on', tone: 'bg-good-bg text-good-ink' },
  pending: { label: 'Not finished', tone: 'bg-neutral-bg text-neutral-ink' },
  failed: { label: 'Did not go through', tone: 'bg-bad-bg text-bad-ink' },
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })

function Billing() {
  const { user } = Route.useRouteContext()
  const guest = user.isAnonymous === true
  const search = Route.useSearch()
  // A pass picked on the pricing page decides the currency shown.
  const chosen = productById(search.plan)?.currency ?? search.currency
  const [currency, setCurrency] = useState<Currency>(chosen ?? 'KES')
  const [paying, setPaying] = useState<ProductId | null>(null)
  // The pass whose payment could not start, so the reason shows under its button.
  const [failed, setFailed] = useState<ProductId | null>(null)
  const [codeOpen, setCodeOpen] = useState(false)
  const [codeText, setCodeText] = useState('')
  const [promo, setPromo] = useState<{
    code: string
    percentOff: number
  } | null>(null)

  // Shillings until the device says it is elsewhere, unless the link chose already.
  useEffect(() => {
    if (chosen) return
    try {
      setCurrency(
        currencyForZone(Intl.DateTimeFormat().resolvedOptions().timeZone),
      )
    } catch {
      // keep shillings
    }
  }, [chosen])

  // The pass picked on the pricing page, brought into view.
  useEffect(() => {
    if (!search.plan) return
    // After the router's own scroll restoration, which runs once the page has drawn.
    const timer = window.setTimeout(() => {
      document
        .getElementById('passes')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 150)
    return () => window.clearTimeout(timer)
  }, [search.plan])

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
  const orders = useQuery({
    queryKey: ['billing-orders'],
    queryFn: async () => {
      const result = await listOrders()
      if (!result.ok) throw new Error(result.code)
      return result.data.orders
    },
    enabled: !guest,
    retry: false,
  })
  const pay = useMutation({
    mutationFn: async (product: ProductId) => {
      const result = await startCheckout(product, promo?.code)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    // Paystack's page takes over from here; keep the spinner until it loads.
    onSuccess: (data) => window.location.assign(data.url),
    onError: (_error, product) => {
      setPaying(null)
      setFailed(product)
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
  const onPass = current !== undefined && current.plan !== 'free'
  const daysLeft =
    onPass && current.until
      ? Math.max(
          0,
          Math.ceil((new Date(current.until).getTime() - Date.now()) / 864e5),
        )
      : null
  const busy = paying !== null

  const total = (product: Product, off: number) =>
    money(
      discounted(amountMinor(product), off, product.currency) / 100,
      product.currency,
    )

  const priceWithPromo = (product: Product) =>
    promo ? (
      <>
        <s className="text-xl text-faint">
          {money(product.price, product.currency)}
        </s>{' '}
        {total(product, promo.percentOff)}
      </>
    ) : (
      money(product.price, product.currency)
    )

  const payAction = (product: Product | null, c: Currency) => {
    if (!product) {
      return current?.plan === 'free' ? (
        <p className="text-center text-sm font-bold text-muted">
          Your plan now
        </p>
      ) : null
    }
    if (guest) {
      return (
        <Link
          to="/sign-up"
          search={{ next: `/billing?plan=${product.id}&currency=${c}` }}
          className={`${PAY_BUTTON} bg-accent-strong text-on-fill hover:bg-accent-strong-hover`}
        >
          Create an account to buy
        </Link>
      )
    }
    if (current && isSmaller(product, current.plan)) {
      return (
        <p className="text-center text-sm font-bold text-muted">
          You can buy this when your current pass ends
        </p>
      )
    }
    const mine = paying === product.id
    return (
      <>
        <button
          type="button"
          disabled={busy}
          aria-busy={mine}
          onClick={() => {
            setFailed(null)
            setPaying(product.id)
            pay.mutate(product.id)
          }}
          className={`${PAY_BUTTON} ${
            search.plan === product.id ||
            (!search.plan && (product.id === 'plus' || product.id === 'pro30'))
              ? 'bg-accent-strong text-on-fill hover:bg-accent-strong-hover'
              : 'border border-border-strong text-ink hover:bg-surface-muted'
          }`}
        >
          {mine ? (
            <>
              <Spinner />
              Opening Paystack…
            </>
          ) : (
            `Pay ${total(product, promo?.percentOff ?? 0)}`
          )}
        </button>
        {failed === product.id && pay.isError ? (
          <p role="alert" className="mt-2 text-sm font-bold text-bad-ink">
            {sentence(pay.error.message)}
          </p>
        ) : null}
      </>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6">
      <header>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
          Plan and billing
        </h1>
        <p className="mt-1.5 text-sm text-faint">
          Passes, not subscriptions: you pay once and nothing renews on its own.
        </p>
      </header>

      <section aria-labelledby="now" className={CARD}>
        <h2 id="now" className="font-display text-lg font-bold text-ink">
          Your plan
        </h2>
        {usage.isPending ? (
          <div
            aria-busy="true"
            aria-label="Loading your plan"
            className="mt-2 h-6 w-1/2 animate-pulse rounded bg-surface-sunken"
          />
        ) : current ? (
          <p className="mt-1 text-[15px] text-ink">
            <span className="font-bold">{planName(current.plan)}</span>
            {onPass && current.until ? (
              <>
                {' '}
                until {day(current.until)}
                {daysLeft !== null ? (
                  <span className="text-muted">
                    {' '}
                    ({daysLeft === 1 ? '1 day' : `${daysLeft} days`} left)
                  </span>
                ) : null}
                . The same pass adds its days. A new allowance starts after each
                30 days of your pass, so a second 7-day pass adds days only. A
                bigger pass starts now with a new allowance, and your unused
                days become days of it by price, never more than you had.
              </>
            ) : (
              <span className="text-muted">
                . A pass lets you download your CV and letters and gives you a
                bigger allowance.
              </span>
            )}
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted">
            We could not load your plan just now.
          </p>
        )}
      </section>

      <section id="passes" aria-labelledby="choose" className="scroll-mt-6">
        <h2
          id="choose"
          className="mb-3 font-display text-lg font-bold text-ink"
        >
          {onPass ? 'Add more days' : 'Choose a pass'}
        </h2>
        <PassPrices
          id="billing-passes"
          currency={currency}
          onCurrency={setCurrency}
          action={payAction}
          price={priceWithPromo}
          picked={search.plan}
          disabled={busy}
        />
        {guest ? null : (
          <div className="mt-3">
            {promo ? (
              <p className="text-sm text-ink">
                Code <span className="font-bold">{promo.code}</span>:{' '}
                {promo.percentOff}% off every pass.{' '}
                <button
                  type="button"
                  disabled={busy}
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
                className="flex flex-wrap items-center gap-2"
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
                  className="min-h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink uppercase"
                />
                <button
                  type="submit"
                  disabled={check.isPending}
                  className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border-strong px-4 text-sm font-bold text-ink hover:bg-surface-muted disabled:opacity-70"
                >
                  {check.isPending ? (
                    <>
                      <Spinner />
                      Checking…
                    </>
                  ) : (
                    'Apply'
                  )}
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
                className="min-h-9 text-sm font-bold text-accent-soft-ink underline"
              >
                Have a promo code?
              </button>
            )}
          </div>
        )}
        <p className="mt-3 text-xs text-faint">
          You pay on Paystack&apos;s secure page and come straight back here. We
          never see your card or M-Pesa PIN.
        </p>
      </section>

      {guest ? null : <UsageCard />}

      {guest ? null : (
        <section aria-labelledby="history" className={CARD}>
          <h2 id="history" className="font-display text-lg font-bold text-ink">
            Payments
          </h2>
          {orders.isPending ? (
            <div
              aria-busy="true"
              aria-label="Loading your payments"
              className="mt-3 flex animate-pulse flex-col gap-2"
            >
              <div className="h-10 rounded-lg bg-surface-sunken" />
              <div className="h-10 rounded-lg bg-surface-sunken" />
            </div>
          ) : orders.isError ? (
            <p className="mt-2 text-sm text-muted">
              We could not load your payments.{' '}
              <button
                type="button"
                onClick={() => void orders.refetch()}
                className="font-bold underline"
              >
                Try again
              </button>
            </p>
          ) : orders.data.length === 0 ? (
            <p className="mt-2 text-sm text-muted">
              No payments yet. Your receipts will be listed here and sent to
              your email.
            </p>
          ) : (
            <ul className="mt-3 flex flex-col">
              {orders.data.map((order) => {
                const product = productById(order.product)
                const status = STATUS[order.status]
                return (
                  <li
                    key={order.reference}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-surface-sunken py-3 first:border-t-0"
                  >
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold text-ink">
                        {product?.label ?? `${order.days} days`} pass
                      </p>
                      <p className="text-[13px] text-muted">
                        {day(order.paidAt ?? order.createdAt)} · Ref{' '}
                        <span className="font-mono">{order.reference}</span>
                        {order.promoCode ? ` · Code ${order.promoCode}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[15px] font-bold text-ink">
                        {money(order.amountMinor / 100, order.currency)}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-bold ${status.tone}`}
                      >
                        {status.label}
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="mt-3 text-xs text-faint">
            A question about a payment?{' '}
            <Link to="/support" className="font-bold underline">
              Write to us
            </Link>{' '}
            with the reference.
          </p>
        </section>
      )}
    </div>
  )
}
