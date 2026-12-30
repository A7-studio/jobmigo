import { useEffect, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import { confirmPayment } from '#/lib/billing-api'
import type { PaymentStatus } from '#/lib/billing-api'
import { AFTER_PAY_KEY } from '#/components/jobs/prepare-banner'

export const Route = createFileRoute('/_app/billing/return')({
  head: () => ({ meta: [{ title: 'Your payment | Jobmigo' }] }),
  validateSearch: (search: Record<string, unknown>) => ({
    reference: typeof search.reference === 'string' ? search.reference : '',
  }),
  component: PaymentReturn,
})

const ATTEMPTS = 10
const WAIT_MS = 3000

type View = PaymentStatus | 'checking' | 'error'

const WORDS: Record<View, { title: string; body: string }> = {
  checking: {
    title: 'Checking your payment…',
    body: 'This takes a few seconds. M-Pesa can take a little longer.',
  },
  granted: {
    title: 'Your pass is on',
    body: 'Thank you. Plan and billing shows your pass, when it ends and your allowance.',
  },
  paid: {
    title: 'We have your payment',
    body: 'Your pass is taking a little longer to switch on. It will appear soon. If it does not within a few minutes, write to us and we will fix it by hand.',
  },
  pending: {
    title: 'We have not received the payment yet',
    body: 'If you approved it on your phone, wait a minute and check again. Nothing is charged until it goes through.',
  },
  failed: {
    title: 'That payment did not go through',
    body: 'You have not been given a pass. If money left your account, write to us with the time and amount.',
  },
  unknown: {
    title: 'We could not find that payment',
    body: 'Start again from Your pass, in Me.',
  },
  error: {
    title: 'We could not check your payment',
    body: 'Try again in a moment. If you paid, you will not be charged twice.',
  },
}

function PaymentReturn() {
  const { reference } = Route.useSearch()
  const client = useQueryClient()
  const [view, setView] = useState<View>('checking')
  const [round, setRound] = useState(0)
  // The job they were on when they chose to pay, so they can carry on with it.
  const [job, setJob] = useState<string | null>(null)
  useEffect(() => {
    try {
      const path = sessionStorage.getItem(AFTER_PAY_KEY)
      if (path && /^\/jobs\/[\w-]+$/.test(path)) setJob(path)
    } catch {
      // No storage in this window: the usual links still show.
    }
  }, [])

  useEffect(() => {
    if (!reference) {
      setView('unknown')
      return
    }
    let stopped = false
    let timer: number | undefined
    const check = async (attempt: number) => {
      const result = await confirmPayment(reference)
      if (stopped) return
      if (!result.ok) {
        setView(result.code === 'not_found' ? 'unknown' : 'error')
        return
      }
      setView(result.data.status)
      if (result.data.status === 'granted') {
        void client.invalidateQueries({ queryKey: ['usage'] })
        return
      }
      const waiting =
        result.data.status === 'pending' || result.data.status === 'paid'
      if (waiting && attempt + 1 < ATTEMPTS) {
        timer = window.setTimeout(() => void check(attempt + 1), WAIT_MS)
      }
    }
    setView('checking')
    void check(0)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [reference, client, round])

  const words = WORDS[view]
  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <h1
        role="status"
        className="font-display text-[28px] font-bold tracking-tight text-ink"
      >
        {words.title}
      </h1>
      <p className="text-sm text-body">{words.body}</p>
      <div className="flex flex-wrap gap-2">
        {job && view === 'granted' ? (
          <a href={job} className={BTN_PRIMARY}>
            Back to your job
          </a>
        ) : null}
        <Link
          to="/today"
          className={job && view === 'granted' ? BTN : BTN_PRIMARY}
        >
          Back to Today
        </Link>
        <Link to="/billing" className={BTN}>
          Plan and billing
        </Link>
        {view === 'pending' || view === 'paid' || view === 'error' ? (
          <button
            type="button"
            className={BTN}
            onClick={() => setRound((n) => n + 1)}
          >
            Check again
          </button>
        ) : null}
      </div>
    </div>
  )
}
