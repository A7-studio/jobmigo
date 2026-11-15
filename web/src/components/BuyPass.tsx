import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { startCheckout } from '#/lib/billing-api'
import { PRODUCTS, kes } from '#/lib/pricing'
import type { ProductId } from '#/lib/pricing'
import { getUsage, planName } from '#/lib/usage-api'
import { useGuest } from '#/lib/useMe'

const sentence = (code: string) =>
  code === 'billing_not_configured'
    ? 'Payments are not open yet. Please check back soon.'
    : code === 'account_required'
      ? 'Create a free account first.'
      : 'We could not start the payment. Nothing was charged. Try again.'

/** Buy a pass: pick how long, pay by M-Pesa or card on Paystack, and come back. */
export function BuyPass() {
  const guest = useGuest()
  const [picked, setPicked] = useState<ProductId | null>(null)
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
      const result = await startCheckout(product)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    onSuccess: (data) => {
      window.location.assign(data.url)
    },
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
                    {pay.isPending && picked === product.id
                      ? 'Opening payment…'
                      : kes(product.kes)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-faint">
            Pay by M-Pesa or card. Prices include taxes. Paystack takes the
            payment, and we never see your card or M-Pesa PIN.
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
