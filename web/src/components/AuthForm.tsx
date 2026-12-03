import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { LANDING_PATH } from '#/lib/app-nav'
import { authClient } from '#/lib/auth-client'
import { AuthShell } from './AuthShell'
import { Spinner } from './Spinner'
import { codeMessage, googleMessage } from '#/lib/auth-copy'
import { CODE_LENGTH, codeFromText, digitsOnly } from '#/lib/code-input'

type Mode = 'sign-in' | 'sign-up'
type Busy = 'google' | 'send' | 'verify' | null
type Errors = { email?: string; code?: string; form?: string }

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const RESEND_AFTER_SECONDS = 30
/** An account made this recently is treated as new. */
const NEW_ACCOUNT_MS = 60_000
const UNREACHABLE =
  'Could not reach the server. Check your connection and try again.'

const COPY = {
  'sign-in': {
    title: 'Welcome back',
    lead: 'Sign in to pick up where you left off.',
    switchText: 'New to Jobmigo?',
    switchLink: 'Create an account',
    switchTo: '/sign-up',
  },
  'sign-up': {
    title: 'Let’s make job hunting feel lighter.',
    lead: 'Create your free account. It takes under a minute.',
    switchText: 'No card needed. Already have an account?',
    switchLink: 'Sign in',
    switchTo: '/sign-in',
  },
} as const

export function AuthForm({
  mode,
  google,
  googleError,
  next: returnTo,
}: {
  mode: Mode
  google: boolean
  googleError?: string
  /** A page on this site to return to, already checked by the route. */
  next?: string
}) {
  const copy = COPY[mode]
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [errors, setErrors] = useState<Errors>(() => {
    const form = googleMessage(googleError)
    return form ? { form } : {}
  })
  const [busy, setBusy] = useState<Busy>(null)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  /** The address a code was sent to. Set means the second step is showing. */
  const [sentTo, setSentTo] = useState('')
  const [wait, setWait] = useState(0)
  const emailRef = useRef<HTMLInputElement>(null)
  const codeRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait((left) => left - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  useEffect(() => {
    if (sentTo) codeRef.current?.focus()
  }, [sentTo])

  async function send(address: string) {
    setErrors({})
    setBusy('send')
    try {
      const { error } = await authClient.emailOtp.sendVerificationOtp({
        email: address,
        type: 'sign-in',
      })
      if (error) {
        setErrors({ form: codeMessage(error.code, error.status) })
      } else {
        setCode('')
        setSentTo(address)
        setWait(RESEND_AFTER_SECONDS)
      }
    } catch {
      setErrors({ form: UNREACHABLE })
    }
    setBusy(null)
  }

  function onEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const address = email.trim()
    if (!EMAIL_PATTERN.test(address)) {
      setErrors({ email: 'Enter a valid email address.' })
      emailRef.current?.focus()
      return
    }
    void send(address)
  }

  function onCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void verify(code)
  }

  /** Typing or pasting the sixth digit signs in without another tap. */
  function onCodeChange(value: string) {
    const next = digitsOnly(value)
    setCode(next)
    if (next.length === CODE_LENGTH && busy === null) void verify(next)
  }

  async function pasteCode() {
    setErrors({})
    try {
      const found = codeFromText(await navigator.clipboard.readText())
      if (found) onCodeChange(found)
      else setErrors({ code: 'No 6-digit code found in what you copied.' })
    } catch {
      setErrors({
        code: 'Could not read what you copied. Paste it into the box instead.',
      })
    }
    codeRef.current?.focus()
  }

  async function verify(value: string) {
    const otp = digitsOnly(value)
    if (otp.length !== CODE_LENGTH) {
      setErrors({ code: 'Enter the 6 digits from the email.' })
      codeRef.current?.focus()
      return
    }
    setErrors({})
    setBusy('verify')
    try {
      const { data, error } = await authClient.signIn.emailOtp({
        email: sentTo,
        otp,
      })
      if (error) {
        setErrors({ code: codeMessage(error.code, error.status) })
        codeRef.current?.focus()
        setBusy(null)
        return
      }
      queryClient.clear()
      const isNew =
        Date.now() - new Date(data.user.createdAt).getTime() < NEW_ACCOUNT_MS
      if (returnTo) await navigate({ href: returnTo })
      else
        await navigate({
          to: mode === 'sign-up' && isNew ? '/onboarding' : LANDING_PATH,
        })
    } catch {
      setErrors({ form: UNREACHABLE })
    }
    setBusy(null)
  }

  async function onGoogle() {
    setErrors({})
    setBusy('google')
    try {
      const { error } = await authClient.signIn.social({
        provider: 'google',
        callbackURL: returnTo ?? LANDING_PATH,
        newUserCallbackURL:
          returnTo ?? (mode === 'sign-up' ? '/onboarding' : LANDING_PATH),
        errorCallbackURL: returnTo
          ? `/${mode}?next=${encodeURIComponent(returnTo)}`
          : `/${mode}`,
      })
      // On success the browser is already leaving for Google, so keep the spinner.
      if (!error) return
      setErrors({ form: googleMessage('failed') })
    } catch {
      setErrors({ form: UNREACHABLE })
    }
    setBusy(null)
  }

  return (
    <AuthShell mode={mode}>
      <div>
        <h1 className="text-4xl leading-[1.1] font-bold sm:text-[42px]">
          {sentTo ? 'Check your email' : copy.title}
        </h1>
        <p className="mt-3 text-[17px] leading-normal break-words text-muted">
          {sentTo ? `We sent a 6-digit code to ${sentTo}.` : copy.lead}
        </p>
      </div>

      <div role="alert" aria-live="polite" className="empty:hidden">
        {errors.form && (
          <p className="rounded-md bg-bad-bg px-3 py-2 text-sm font-semibold text-bad-ink">
            {errors.form}
          </p>
        )}
      </div>

      {sentTo ? (
        <>
          <form onSubmit={onCode} noValidate className="flex flex-col gap-4">
            <Field
              id="code"
              label="6-digit code"
              error={errors.code}
              hint="It works for 10 minutes. Check your spam folder too."
            >
              <div className="relative">
                <div className="flex justify-between gap-2" aria-hidden="true">
                  {Array.from({ length: CODE_LENGTH }, (_, i) => (
                    <div
                      key={i}
                      className={`flex h-14 w-full items-center justify-center rounded-md border-[1.5px] bg-surface font-mono text-3xl font-bold text-ink ${
                        errors.code
                          ? 'border-alert'
                          : i === Math.min(code.length, CODE_LENGTH - 1)
                            ? 'border-ink'
                            : 'border-border-strong'
                      }`}
                    >
                      {code[i] ?? ''}
                    </div>
                  ))}
                </div>
                <input
                  ref={codeRef}
                  id="code"
                  name="code"
                  value={code}
                  onChange={(e) => onCodeChange(e.target.value)}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="one-time-code"
                  maxLength={CODE_LENGTH}
                  spellCheck={false}
                  aria-invalid={Boolean(errors.code)}
                  aria-describedby={errors.code ? 'code-error' : 'code-hint'}
                  className="absolute inset-0 h-full w-full cursor-text bg-transparent text-transparent caret-transparent opacity-0"
                />
              </div>
              {typeof navigator !== 'undefined' && 'clipboard' in navigator && (
                <button
                  type="button"
                  onClick={() => void pasteCode()}
                  disabled={busy !== null}
                  className={`${TEXT_BUTTON} self-start`}
                >
                  Paste code
                </button>
              )}
            </Field>
            <button type="submit" disabled={busy !== null} className={PRIMARY}>
              {busy === 'verify' ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
          <div className="flex flex-wrap gap-x-6">
            <button
              type="button"
              onClick={() => void send(sentTo)}
              disabled={busy !== null || wait > 0}
              className={`${TEXT_BUTTON} disabled:text-faint`}
            >
              {busy === 'send'
                ? 'Sending…'
                : wait > 0
                  ? `Send a new code in ${wait}s`
                  : 'Send a new code'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSentTo('')
                setErrors({})
              }}
              disabled={busy !== null}
              className={TEXT_BUTTON}
            >
              Use a different email
            </button>
          </div>
        </>
      ) : (
        <>
          {google && (
            <>
              <button
                type="button"
                onClick={onGoogle}
                disabled={busy !== null}
                className={`${PRIMARY} inline-flex items-center justify-center gap-2`}
              >
                {busy === 'google' ? (
                  <Spinner />
                ) : (
                  <span
                    aria-hidden="true"
                    className="font-display text-lg font-bold"
                  >
                    G
                  </span>
                )}
                {busy === 'google' ? 'Opening Google…' : 'Continue with Google'}
              </button>
              <div className="flex items-center gap-3 text-[13px] text-faint">
                <span className="h-px flex-1 bg-border" />
                or use your email
                <span className="h-px flex-1 bg-border" />
              </div>
            </>
          )}
          <form onSubmit={onEmail} noValidate className="flex flex-col gap-4">
            <Field id="email" label="Email" error={errors.email}>
              <input
                ref={emailRef}
                id="email"
                name="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@email.com"
                autoComplete="email"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'email-error' : undefined}
                className={INPUT}
              />
            </Field>
            <button
              type="submit"
              disabled={busy !== null}
              className={google ? SECONDARY : PRIMARY}
            >
              {busy === 'send' ? 'Sending…' : 'Email me a code'}
            </button>
          </form>
          <p className="text-[13px] leading-normal text-muted">
            By continuing you agree to the{' '}
            <a
              href="/privacy"
              target="_blank"
              rel="noreferrer"
              className={LINK}
            >
              Privacy Policy
            </a>{' '}
            and{' '}
            <a href="/terms" target="_blank" rel="noreferrer" className={LINK}>
              Terms
            </a>
            .
          </p>
        </>
      )}

      <p className="text-[13px] leading-normal text-faint">
        {copy.switchText}{' '}
        <Link
          to={copy.switchTo}
          search={returnTo ? { next: returnTo } : {}}
          className={LINK}
        >
          {copy.switchLink}
        </Link>
      </p>
    </AuthShell>
  )
}

const PRIMARY =
  'min-h-12 w-full rounded-full bg-accent-strong px-5 text-base font-bold text-on-fill transition-colors hover:bg-accent-strong-hover disabled:opacity-70'
const SECONDARY =
  'min-h-12 w-full rounded-full border border-border-strong bg-surface px-5 text-[15px] font-bold text-ink hover:bg-surface-muted disabled:opacity-70'
const TEXT_BUTTON = 'min-h-11 text-sm font-bold text-accent-strong'
const LINK = 'font-bold text-accent-strong'

/** One box that reads as six: big, centred, evenly spaced digits with a rule under each. */
const INPUT =
  'min-h-12 w-full rounded-md border-[1.5px] border-border-strong bg-surface px-3.5 text-base text-ink aria-[invalid=true]:border-alert'

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string
  label: string
  error?: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-bold text-muted">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-xs font-medium text-faint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm font-semibold text-alert">
          {error}
        </p>
      )}
    </div>
  )
}
