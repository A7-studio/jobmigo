import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import {
  disconnectBrowser,
  getBrowsers,
  makePairingCode,
} from '#/lib/extension-api'

/** Connect the autofill browser extension: a short code the person types into it. */
export function ExtensionCard() {
  const client = useQueryClient()
  const browsers = useQuery({
    queryKey: ['extension-browsers'],
    queryFn: async () => {
      const result = await getBrowsers()
      if (!result.ok) throw new Error(result.code)
      return result.data.browsers
    },
    retry: false,
  })
  const [pairing, setPairing] = useState<{
    code: string
    until: number
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!pairing) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [pairing])

  const secondsLeft = pairing
    ? Math.max(0, Math.round((pairing.until - now) / 1000))
    : 0
  const live = pairing !== null && secondsLeft > 0

  async function connect() {
    setBusy(true)
    setProblem(null)
    const result = await makePairingCode()
    setBusy(false)
    if (!result.ok) {
      setProblem(
        result.code === 'too_many_requests'
          ? 'Too many codes made. Try again in an hour.'
          : 'We could not make a code. Try again.',
      )
      return
    }
    setNow(Date.now())
    setPairing({
      code: result.data.code,
      until: Date.parse(result.data.expiresAt),
    })
    void client.invalidateQueries({ queryKey: ['extension-browsers'] })
  }

  async function disconnect(id: string) {
    const result = await disconnectBrowser(id)
    if (!result.ok) setProblem('We could not disconnect it. Try again.')
    void client.invalidateQueries({ queryKey: ['extension-browsers'] })
  }

  return (
    <section
      aria-labelledby="extension"
      className="rounded-2xl border border-border bg-surface p-5"
    >
      <h2 id="extension" className="font-display text-lg font-bold text-ink">
        Autofill extension
      </h2>
      <p className="mt-1 text-sm text-muted">
        Fills job application forms from your confirmed profile. You review the
        form and press submit yourself. Make a code, then type it into the
        extension.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={BTN_PRIMARY}
          disabled={busy}
          onClick={() => void connect()}
        >
          {busy ? 'Making a code…' : 'Make a connection code'}
        </button>
        {live ? (
          <p role="status" className="text-sm text-muted">
            <span
              aria-label={`Your code is ${pairing.code.split('').join(' ')}`}
              className="font-mono text-2xl font-bold tracking-widest text-ink"
            >
              {pairing.code}
            </span>{' '}
            works once, for {Math.floor(secondsLeft / 60)}:
            {String(secondsLeft % 60).padStart(2, '0')} more.
          </p>
        ) : pairing ? (
          <p role="status" className="text-sm text-muted">
            That code has expired. Make a new one.
          </p>
        ) : null}
      </div>
      {problem ? (
        <p role="alert" className="mt-2 text-sm text-alert-ink">
          {problem}
        </p>
      ) : null}
      {browsers.data && browsers.data.length > 0 ? (
        <ul className="mt-4 flex flex-col">
          {browsers.data.map((browser) => (
            <li
              key={browser.id}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-sunken py-3"
            >
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-ink">
                  {browser.label}
                </p>
                <p className="text-[13px] text-muted">
                  Connected {new Date(browser.createdAt).toLocaleDateString()}
                  {browser.lastUsedAt
                    ? `, last used ${new Date(browser.lastUsedAt).toLocaleDateString()}`
                    : ', not used yet'}
                </p>
              </div>
              <button
                type="button"
                className={BTN}
                aria-label={`Disconnect ${browser.label}`}
                onClick={() => void disconnect(browser.id)}
              >
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
