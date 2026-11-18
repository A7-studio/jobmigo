import { useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY, Problem } from '#/components/cv/parts'
import { retryOrder, searchPeople, stuckOrders } from '#/lib/people-api'
import { money } from '#/lib/pricing'
import { useMe } from '#/lib/useMe'

export const Route = createFileRoute('/_app/admin/people')({
  head: () => ({ meta: [{ title: 'People | Jobmigo' }] }),
  component: PeoplePage,
})

const CARD = 'rounded-2xl border border-border bg-surface p-5'
const day = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : ''

function PeoplePage() {
  const me = useMe()
  const client = useQueryClient()
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const perms =
    me.data?.ok === true ? (me.data.me.staff?.permissions ?? []) : []
  const reader = perms.includes('users.read')
  const writer = perms.includes('users.write')

  const found = useQuery({
    queryKey: ['admin-people', term],
    enabled: reader && term.length >= 2,
    retry: false,
    queryFn: async () => {
      const r = await searchPeople(term)
      if (!r.ok) throw new Error(r.code)
      return r.data.people
    },
  })
  const stuck = useQuery({
    queryKey: ['admin-stuck'],
    enabled: reader,
    retry: false,
    queryFn: async () => {
      const r = await stuckOrders()
      if (!r.ok) throw new Error(r.code)
      return r.data.orders
    },
  })
  const retry = useMutation({
    mutationFn: async (reference: string) => {
      const r = await retryOrder(reference)
      if (!r.ok) throw new Error(r.code)
      return r.data.outcome
    },
    onSettled: () =>
      void client.invalidateQueries({ queryKey: ['admin-stuck'] }),
  })

  if (me.isPending)
    return <div aria-busy="true" className="h-40 animate-pulse" />
  if (!reader) {
    return (
      <div className="mx-auto flex max-w-[720px] flex-col gap-3">
        <Problem
          title="This page is for staff"
          body="Your account may not look people up."
        >
          <Link to="/settings" className={BTN}>
            Back to Settings
          </Link>
        </Problem>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-5">
      <header>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
          People
        </h1>
        <p className="mt-1.5 text-sm text-faint">
          Find someone by email or name, see their payments, and fix a payment
          that did not give a pass.
        </p>
      </header>

      {stuck.data && stuck.data.length > 0 ? (
        <section className={`${CARD} border-warn`} aria-labelledby="stuck">
          <h2 id="stuck" className="font-display text-lg font-bold text-ink">
            Paid, but no pass yet
          </h2>
          <ul className="mt-2 flex flex-col divide-y divide-border">
            {stuck.data.map((o) => (
              <li
                key={o.reference}
                className="flex flex-wrap items-center gap-3 py-2 text-sm"
              >
                <span className="min-w-0 flex-1 break-words">
                  {o.email} · {money(o.amountMinor / 100, o.currency)} ·{' '}
                  {day(o.paidAt)}
                  <span className="block text-xs text-faint">
                    {o.reference}
                  </span>
                </span>
                {writer ? (
                  <button
                    type="button"
                    className={BTN}
                    disabled={retry.isPending}
                    onClick={() => retry.mutate(o.reference)}
                  >
                    Give the pass now
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {retry.isError ? (
            <p role="alert" className="mt-2 text-sm font-bold text-bad-ink">
              That did not work. Nothing changed.
            </p>
          ) : null}
        </section>
      ) : null}

      <form
        className={`${CARD} flex flex-wrap items-end gap-3`}
        onSubmit={(event) => {
          event.preventDefault()
          setTerm(q.trim())
        }}
      >
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-bold text-ink">
          Email or name
          <input
            className="min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm font-normal"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <button
          type="submit"
          className={BTN_PRIMARY}
          disabled={q.trim().length < 2}
        >
          Search
        </button>
      </form>

      {found.isError ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          That search did not work. Try again.
        </p>
      ) : null}
      {found.data?.length === 0 ? (
        <p className="text-sm text-muted">No one matches that.</p>
      ) : null}
      {found.data?.map((p) => (
        <section key={p.id} className={CARD}>
          <h2 className="break-words font-display text-lg font-bold text-ink">
            {p.name}
          </h2>
          <p className="break-words text-sm text-muted">
            {p.email} · joined {day(p.joined)} ·{' '}
            {p.guest
              ? 'guest'
              : p.verified
                ? 'email confirmed'
                : 'email not confirmed'}
          </p>
          {p.orders.length === 0 ? (
            <p className="mt-2 text-sm text-faint">No payments.</p>
          ) : (
            <ul className="mt-2 flex flex-col divide-y divide-border text-sm">
              {p.orders.map((o) => (
                <li key={o.reference} className="py-1.5">
                  {money(o.amountMinor / 100, o.currency)} · {o.product} ·{' '}
                  {o.status} · {day(o.createdAt)}
                  <span className="block text-xs text-faint">
                    {o.reference}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {writer ? (
            <Link to="/admin/passes" className={`${BTN} mt-3`}>
              Manage their pass
            </Link>
          ) : null}
        </section>
      ))}
    </div>
  )
}
