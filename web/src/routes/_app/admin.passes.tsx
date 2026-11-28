import { useEffect, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY, Problem } from '#/components/cv/parts'
import { PromoCodesAdmin } from '#/components/PromoCodesAdmin'
import { grantPass, lookupPerson } from '#/lib/passes-api'
import type { PassPlan, Person } from '#/lib/passes-api'
import { planName } from '#/lib/usage-api'
import { useMe } from '#/lib/useMe'

export const Route = createFileRoute('/_app/admin/passes')({
  head: () => ({ meta: [{ title: 'Passes | Jobmigo' }] }),
  component: PassesPage,
})

const CARD = 'rounded-2xl border border-border bg-surface p-5'
const FIELD =
  'min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm'

const CHOICES: { plan: PassPlan; days: number; label: string }[] = [
  { plan: 'starter', days: 30, label: 'Starter, 30 days' },
  { plan: 'plus', days: 30, label: 'Plus, 30 days' },
  { plan: 'ke_pro', days: 30, label: 'Pro, 30 days' },
  { plan: 'week', days: 7, label: 'Global, 7 days' },
  { plan: 'pro', days: 30, label: 'Global, 30 days' },
  { plan: 'pro', days: 90, label: 'Global, 90 days' },
  { plan: 'free', days: 0, label: 'End their pass' },
]

class StepError extends Error {
  readonly code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

const sentence = (code: string) =>
  code === 'not_found'
    ? 'No one has signed in with that email yet.'
    : code === 'forbidden'
      ? 'Your account may not change passes.'
      : code === 'pass_running'
        ? 'They are on a bigger pass that is still running. End it first if you want to give them a smaller one.'
        : code === 'validation_failed'
          ? 'Check the email and give a short reason.'
          : 'That did not work. Nothing changed. Try again.'

const when = (iso: string | null) =>
  iso === null
    ? ''
    : ` until ${new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`

function PassesPage() {
  const me = useMe()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [reason, setReason] = useState('')
  const [choice, setChoice] = useState(1)
  const [person, setPerson] = useState<Person | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const signedOut = me.data?.ok === false && me.data.code === 'unauthorized'
  const staff =
    me.data?.ok === true &&
    (me.data.me.staff?.permissions.includes('users.write') ?? false)

  useEffect(() => {
    if (signedOut) void navigate({ to: '/sign-in' })
  }, [signedOut, navigate])

  const find = useMutation({
    mutationFn: async () => {
      const result = await lookupPerson(email.trim())
      if (!result.ok) throw new StepError(result.code)
      return result.data
    },
    onSuccess: (data) => {
      setPerson(data)
      setDone(null)
    },
    onError: () => setPerson(null),
  })
  const give = useMutation({
    mutationFn: async () => {
      setDone(null)
      const picked = CHOICES[choice]
      const result = await grantPass({
        email: email.trim(),
        plan: picked.plan,
        days: picked.days,
        reason: reason.trim(),
      })
      if (!result.ok) throw new StepError(result.code)
      return result.data
    },
    onSuccess: (data) => {
      setPerson(data)
      setReason('')
      setDone(
        data.plan === 'free'
          ? 'Their pass has ended.'
          : `Done. ${planName(data.plan)}${when(data.until)}.`,
      )
    },
  })

  if (me.isPending || signedOut) {
    return <div aria-busy="true" className="h-40 animate-pulse" />
  }
  if (!staff) {
    return (
      <div className="mx-auto flex max-w-[720px] flex-col gap-3">
        <Problem
          title="This page is for staff"
          body="It gives people a pass. Your account may not do that."
        >
          <Link to="/settings" className={BTN}>
            Back to Settings
          </Link>
        </Problem>
      </div>
    )
  }

  const err = (e: unknown) =>
    sentence(e instanceof StepError ? e.code : 'unexpected')

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-5">
      <header>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
          Give someone a pass
        </h1>
        <p className="mt-1.5 text-sm text-faint">
          For pilot users and anyone who paid another way. Every change is
          logged with your reason.
        </p>
      </header>

      <form
        className={`${CARD} flex flex-col gap-3`}
        onSubmit={(event) => {
          event.preventDefault()
          find.mutate()
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
          Their email
          <input
            type="email"
            className={`${FIELD} font-normal`}
            value={email}
            autoComplete="off"
            onChange={(event) => {
              setEmail(event.target.value)
              setPerson(null)
              setDone(null)
            }}
          />
        </label>
        <div>
          <button
            type="submit"
            className={BTN}
            disabled={find.isPending || email.trim() === ''}
          >
            {find.isPending ? 'Looking…' : 'Find them'}
          </button>
        </div>
        {find.isError ? (
          <p role="alert" className="text-sm font-bold text-bad-ink">
            {err(find.error)}
          </p>
        ) : null}
      </form>

      {person ? (
        <form
          className={`${CARD} flex flex-col gap-3`}
          onSubmit={(event) => {
            event.preventDefault()
            give.mutate()
          }}
        >
          <p className="text-sm text-ink">
            <span className="font-bold">{person.name ?? person.email}</span> is
            on the {planName(person.plan)}
            {when(person.until)}.
          </p>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">What to give them</legend>
            {CHOICES.map((c, index) => (
              <label
                key={c.label}
                className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-bold ${
                  choice === index
                    ? 'border-accent-strong bg-accent-soft text-accent-soft-ink'
                    : 'border-border text-ink'
                }`}
              >
                <input
                  type="radio"
                  name="choice"
                  className="sr-only"
                  checked={choice === index}
                  onChange={() => setChoice(index)}
                />
                {c.label}
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
            Why (for the log)
            <input
              type="text"
              maxLength={200}
              className={`${FIELD} font-normal`}
              value={reason}
              placeholder="Pilot user, paid by M-Pesa, refund…"
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <p className="text-xs text-muted">
            Giving the same pass again adds days to the end of it.
          </p>
          <div>
            <button
              type="submit"
              className={BTN_PRIMARY}
              disabled={give.isPending || reason.trim() === ''}
            >
              {give.isPending ? 'Saving…' : 'Save'}
            </button>
          </div>
          {give.isError ? (
            <p role="alert" className="text-sm font-bold text-bad-ink">
              {err(give.error)}
            </p>
          ) : null}
          {done ? (
            <p role="status" className="text-sm font-bold text-good-ink">
              {done}
            </p>
          ) : null}
        </form>
      ) : null}

      <PromoCodesAdmin />
    </div>
  )
}
