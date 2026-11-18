import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { authClient } from '#/lib/auth-client'
import { AuthShell } from './AuthShell'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const INPUT =
  'min-h-12 w-full rounded-md border-[1.5px] border-border-strong bg-surface px-3.5 text-base text-ink aria-[invalid=true]:border-alert'
const BUTTON =
  'min-h-12 w-full rounded-full bg-accent-strong px-5 text-base font-bold text-on-fill transition-colors hover:bg-accent-strong-hover disabled:opacity-70'

function Message({ text }: { text: string }) {
  return (
    <p
      role="alert"
      className="rounded-md bg-bad-bg px-3 py-2 text-sm font-semibold text-bad-ink"
    >
      {text}
    </p>
  )
}

/** Ask for a reset link. The answer is the same whether or not the address has an account. */
export function ForgotPassword() {
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const email = String(new FormData(event.currentTarget).get('email') ?? '')
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Enter a valid email address.')
      return
    }
    setError('')
    setBusy(true)
    try {
      await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: '/reset-password',
      })
      setSent(true)
    } catch {
      setError('Could not reach the server. Check your connection.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell mode="sign-in">
      <div>
        <h1 className="text-4xl leading-[1.1] font-bold sm:text-[42px]">
          Forgot your password?
        </h1>
        <p className="mt-3 text-[17px] leading-normal text-muted">
          Enter your email and we will send you a link to choose a new one.
        </p>
      </div>
      {sent ? (
        <p
          role="status"
          className="rounded-md bg-good-bg px-3 py-3 text-sm font-semibold text-good-ink"
        >
          If there is an account for that address, a link is on its way. It
          works for one hour.
        </p>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {error ? <Message text={error} /> : null}
          <div className="flex flex-col gap-1">
            <label htmlFor="email" className="text-sm font-bold text-muted">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@email.com"
              className={INPUT}
            />
          </div>
          <button type="submit" disabled={busy} className={BUTTON}>
            {busy ? 'Sending…' : 'Send me the link'}
          </button>
        </form>
      )}
      <p className="text-[13px] text-faint">
        <Link to="/sign-in" className="font-bold text-accent-strong">
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  )
}

/** The page the emailed link lands on. The token is in the address. */
export function ResetPassword({ token }: { token: string }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const password = String(
      new FormData(event.currentTarget).get('password') ?? '',
    )
    if (password.length < 8) {
      setError('Use at least 8 characters.')
      return
    }
    setError('')
    setBusy(true)
    try {
      const { error: failed } = await authClient.resetPassword({
        newPassword: password,
        token,
      })
      if (failed) {
        setError(
          'That link has expired or was already used. Ask for a new one.',
        )
        return
      }
      await navigate({ to: '/sign-in' })
    } catch {
      setError('Could not reach the server. Check your connection.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell mode="sign-in">
      <div>
        <h1 className="text-4xl leading-[1.1] font-bold sm:text-[42px]">
          Choose a new password
        </h1>
      </div>
      {token ? (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {error ? <Message text={error} /> : null}
          <div className="flex flex-col gap-1">
            <label htmlFor="password" className="text-sm font-bold text-muted">
              New password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              className={INPUT}
            />
          </div>
          <button type="submit" disabled={busy} className={BUTTON}>
            {busy ? 'Saving…' : 'Save new password'}
          </button>
        </form>
      ) : (
        <Message text="This link is not complete. Ask for a new one." />
      )}
      <p className="text-[13px] text-faint">
        <Link to="/forgot-password" className="font-bold text-accent-strong">
          Ask for a new link
        </Link>
      </p>
    </AuthShell>
  )
}
