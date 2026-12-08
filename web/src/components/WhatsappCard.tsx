import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import { Spinner } from '#/components/Spinner'
import {
  alertsLeft,
  getWhatsapp,
  removeWhatsapp,
  resumeWhatsapp,
  sendWhatsappCode,
  stopWhatsapp,
  verifyWhatsapp,
  whatsappProblem,
} from '#/lib/whatsapp-api'
import type { WhatsappState } from '#/lib/whatsapp-api'
import type { Result } from '#/lib/profile-api'
import { showPlanGate } from '#/lib/plan-gate'

const INPUT =
  'min-h-11 w-full rounded-md border-[1.5px] border-border-strong bg-surface px-3 text-[15px] text-ink'

/**
 * WhatsApp job alerts, part of the paid passes: add a number, type back the code we
 * send to it, and get one message after the daily search when there are new jobs. It
 * stays hidden until the service has WhatsApp switched on.
 */
export function WhatsappCard() {
  const client = useQueryClient()
  const query = useQuery({
    queryKey: ['whatsapp'],
    queryFn: async () => {
      const result = await getWhatsapp()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
  })
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  // After "Use another number" the code box goes away without waiting for the server.
  const [changing, setChanging] = useState(false)

  const state = query.data
  if (!state?.available) return null

  async function act(name: string, run: () => Promise<Result<WhatsappState>>) {
    setBusy(name)
    setProblem(null)
    const result = await run()
    setBusy(null)
    if (!result.ok) {
      showPlanGate(result.code)
      setProblem(whatsappProblem(result.code))
      return false
    }
    client.setQueryData(['whatsapp'], result.data)
    return true
  }

  async function sendCode(event: React.FormEvent) {
    event.preventDefault()
    if (await act('send', () => sendWhatsappCode(phone.trim()))) {
      setChanging(false)
      setCode('')
    }
  }

  async function confirm(event: React.FormEvent) {
    event.preventDefault()
    if (await act('verify', () => verifyWhatsapp(code.trim()))) setCode('')
  }

  const showNumber = state.status === 'none' || changing
  const showCode = state.status === 'pending' && !changing

  return (
    <section
      aria-labelledby="whatsapp"
      className="rounded-2xl border border-border bg-surface p-5"
    >
      <h2 id="whatsapp" className="font-display text-lg font-bold text-ink">
        WhatsApp job alerts
      </h2>
      <p className="mt-1 text-sm text-muted">
        One message after your daily search when there are new jobs: how many,
        and the best match. Part of the paid passes. You can stop at any time.
      </p>

      {!state.included ? (
        <div className="mt-3">
          <p className="text-sm text-ink">
            Your plan does not include WhatsApp alerts.
          </p>
          <Link to="/billing" className={`${BTN_PRIMARY} mt-3`}>
            See the passes
          </Link>
        </div>
      ) : showNumber ? (
        <form onSubmit={sendCode} className="mt-3 space-y-3">
          <label className="block text-sm font-semibold text-ink">
            Your WhatsApp number
            <input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              className={`${INPUT} mt-1 font-normal`}
              placeholder="+254 712 345 678"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              required
            />
          </label>
          <p className="text-xs text-muted">
            Start with the country code. We send a 6-digit code to confirm it is
            yours. By continuing you agree to get job alerts there.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy !== null || phone.trim().length < 8}
              className={BTN_PRIMARY}
            >
              {busy === 'send' ? <Spinner /> : null}
              {busy === 'send' ? 'Sending…' : 'Send code'}
            </button>
            {changing ? (
              <button
                type="button"
                className={BTN}
                onClick={() => setChanging(false)}
              >
                Cancel
              </button>
            ) : null}
          </div>
        </form>
      ) : showCode ? (
        <form onSubmit={confirm} className="mt-3 space-y-3">
          <label className="block text-sm font-semibold text-ink">
            Code sent to {state.phoneHint}
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              className={`${INPUT} mt-1 font-normal tracking-widest`}
              placeholder="6 digits"
              value={code}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, ''))
              }
              required
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy !== null || code.length !== 6}
              className={BTN_PRIMARY}
            >
              {busy === 'verify' ? <Spinner /> : null}
              {busy === 'verify' ? 'Checking…' : 'Confirm'}
            </button>
            <button
              type="button"
              className={BTN}
              onClick={() => setChanging(true)}
            >
              Use another number
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-ink">
            {state.status === 'verified' ? (
              <>
                <strong>On</strong> for {state.phoneHint}. {alertsLeft(state)}.
              </>
            ) : (
              <>
                <strong>Paused</strong> for {state.phoneHint}. No alerts are
                sent.
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            {state.status === 'verified' ? (
              <button
                type="button"
                disabled={busy !== null}
                className={BTN}
                onClick={() => void act('stop', () => stopWhatsapp())}
              >
                {busy === 'stop' ? 'Pausing…' : 'Pause alerts'}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy !== null}
                className={BTN_PRIMARY}
                onClick={() => void act('resume', () => resumeWhatsapp())}
              >
                {busy === 'resume' ? 'Turning on…' : 'Turn alerts back on'}
              </button>
            )}
            <button
              type="button"
              className={BTN}
              onClick={() => setChanging(true)}
            >
              Change number
            </button>
            <button
              type="button"
              disabled={busy !== null}
              className={BTN}
              onClick={() => void act('remove', () => removeWhatsapp())}
            >
              Remove number
            </button>
          </div>
        </div>
      )}

      {problem ? (
        <p role="alert" className="mt-3 text-sm font-semibold text-danger">
          {problem}
        </p>
      ) : null}
    </section>
  )
}
