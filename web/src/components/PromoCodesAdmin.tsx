import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import { createPromo, listPromos, togglePromo } from '#/lib/passes-api'

const CARD = 'rounded-2xl border border-border bg-surface p-5'
const FIELD =
  'min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm font-normal'

const sentence = (code: string) =>
  code === 'conflict'
    ? 'A code with that name already exists.'
    : code === 'validation_failed'
      ? 'Use 3 to 24 letters, numbers or dashes, 1 to 90% off, and give a reason.'
      : code === 'forbidden'
        ? 'Your account may not change promo codes.'
        : 'That did not work. Nothing changed. Try again.'

const date = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })

const whole = (text: string) => (text.trim() === '' ? null : Number(text))

/** Make promo codes, see how often each was used, and switch them off. Staff only. */
export function PromoCodesAdmin() {
  const queryClient = useQueryClient()
  const [code, setCode] = useState('')
  const [percent, setPercent] = useState('20')
  const [maxUses, setMaxUses] = useState('')
  const [days, setDays] = useState('')
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')

  const promos = useQuery({
    queryKey: ['admin-promos'],
    queryFn: async () => {
      const result = await listPromos()
      if (!result.ok) throw new Error(result.code)
      return result.data.promos
    },
    retry: false,
  })
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ['admin-promos'] })

  const make = useMutation({
    mutationFn: async () => {
      const result = await createPromo({
        code: code.trim(),
        percentOff: Number(percent),
        maxUses: whole(maxUses),
        days: whole(days),
        note: note.trim(),
        reason: reason.trim(),
      })
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    onSuccess: () => {
      setCode('')
      setMaxUses('')
      setDays('')
      setNote('')
      setReason('')
      void refresh()
    },
  })
  const toggle = useMutation({
    mutationFn: async (input: { code: string; active: boolean }) => {
      const result = await togglePromo({
        ...input,
        reason: input.active ? 'Switched back on' : 'Switched off',
      })
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    onSuccess: () => void refresh(),
  })

  return (
    <section
      aria-labelledby="promos-heading"
      className={`${CARD} flex flex-col gap-3`}
    >
      <h2
        id="promos-heading"
        className="font-display text-lg font-bold text-ink"
      >
        Promo codes
      </h2>
      <p className="text-sm text-muted">
        A code takes a share off any pass. Each person can use a code once, and
        a use counts only when the payment goes through.
      </p>

      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          make.mutate()
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
          Code
          <input
            className={`${FIELD} uppercase`}
            value={code}
            maxLength={24}
            placeholder="LAUNCH20"
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
          Percent off (1 to 90)
          <input
            type="number"
            min={1}
            max={90}
            className={FIELD}
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
          Most uses (empty for no limit)
          <input
            type="number"
            min={1}
            className={FIELD}
            value={maxUses}
            onChange={(e) => setMaxUses(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
          Works for how many days (empty for no end)
          <input
            type="number"
            min={1}
            max={365}
            className={FIELD}
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-bold text-ink sm:col-span-2">
          Note (who it is for)
          <input
            className={FIELD}
            value={note}
            maxLength={200}
            placeholder="Nairobi tech meetup, November"
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-bold text-ink sm:col-span-2">
          Why (for the log)
          <input
            className={FIELD}
            value={reason}
            maxLength={200}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <div className="sm:col-span-2">
          <button
            type="submit"
            className={BTN_PRIMARY}
            disabled={make.isPending || !code.trim() || !reason.trim()}
          >
            {make.isPending ? 'Saving…' : 'Make code'}
          </button>
        </div>
        {make.isError ? (
          <p
            role="alert"
            className="text-sm font-bold text-bad-ink sm:col-span-2"
          >
            {sentence(make.error.message)}
          </p>
        ) : null}
      </form>

      {promos.data && promos.data.length > 0 ? (
        <ul className="flex flex-col">
          {promos.data.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-sunken py-3"
            >
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-ink">
                  {p.code}{' '}
                  <span className="font-normal text-muted">
                    {p.percentOff}% off
                  </span>
                </p>
                <p className="text-[13px] text-muted">
                  Used {p.usedCount}
                  {p.maxUses === null ? '' : ` of ${p.maxUses}`}
                  {p.expiresAt ? `, until ${date(p.expiresAt)}` : ''}
                  {p.active ? '' : ', switched off'}
                  {p.note ? `. ${p.note}` : ''}
                </p>
              </div>
              <button
                type="button"
                className={BTN}
                disabled={toggle.isPending}
                onClick={() =>
                  toggle.mutate({ code: p.code, active: !p.active })
                }
              >
                {p.active ? 'Switch off' : 'Switch on'}
              </button>
            </li>
          ))}
        </ul>
      ) : promos.isError ? (
        <p className="text-sm text-bad-ink">{sentence(promos.error.message)}</p>
      ) : null}
      {toggle.isError ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          {sentence(toggle.error.message)}
        </p>
      ) : null}
    </section>
  )
}
