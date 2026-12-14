import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { usePostHog } from '@posthog/react'
import { BTN_PRIMARY_SM } from '#/components/cv/parts'
import { IconButton } from '#/components/ui/icon-button'
import { authClient } from '#/lib/auth-client'
import { useErrorToast } from '#/lib/notifications'
import { getUsage, planName } from '#/lib/usage-api'

/** Take your data with you, or remove it all. Both only ever touch the signed-in person. */
export function YourData() {
  const toastError = useErrorToast()
  const navigate = useNavigate()
  const posthog = usePostHog()
  const [asking, setAsking] = useState(false)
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
  const pass = usage.data && usage.data.plan !== 'free' ? usage.data : null
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)

  async function download() {
    setExporting(true)
    try {
      const response = await fetch('/api/account/export', {
        credentials: 'same-origin',
      })
      if (!response.ok) throw new Error('export failed')
      const blob = await response.blob()
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = `jobmigo-data-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(link.href)
    } catch {
      toastError(
        'We could not prepare your data just now. Try again in a moment.',
      )
    }
    setExporting(false)
  }

  async function remove() {
    setBusy(true)
    try {
      const response = await fetch('/api/account', {
        method: 'DELETE',
        credentials: 'same-origin',
      })
      if (!response.ok) {
        throw new Error(response.status === 403 ? 'staff' : 'failed')
      }
      await authClient.signOut().catch(() => undefined)
      if (posthog.__loaded) posthog.reset()
      await navigate({ to: '/' })
    } catch (error) {
      setBusy(false)
      toastError(
        error instanceof Error && error.message === 'staff'
          ? 'A staff account is removed by the owner, not from here.'
          : 'We could not delete your account. Nothing was lost. Try again.',
      )
    }
  }

  return (
    <section
      aria-labelledby="your-data"
      className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5"
    >
      <h2 id="your-data" className="font-display text-lg font-bold text-ink">
        Your data
      </h2>
      <p className="text-sm text-muted">
        It is yours. Download everything Jobmigo holds for you, or delete it
        all.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <IconButton
          small
          icon="download"
          label="Download all my data"
          tip={exporting ? 'Preparing…' : 'Download my data'}
          showLabel
          disabled={exporting}
          onClick={() => void download()}
        />
        {!asking ? (
          <IconButton
            small
            icon="trash"
            tone="danger"
            label="Delete my account"
            tip="Delete my account"
            showLabel
            onClick={() => setAsking(true)}
          />
        ) : null}
      </div>
      {asking ? (
        <div
          role="group"
          aria-label="Delete your account?"
          className="flex flex-col gap-2 rounded-xl border border-bad-ink/40 p-3"
        >
          <p className="text-sm font-bold text-bad-ink">
            This deletes your CV, profile, jobs, documents and account for good.
            It cannot be undone.
          </p>
          {pass ? (
            <p className="text-sm font-bold text-bad-ink">
              You are on the {planName(pass.plan)}
              {pass.until
                ? ` until ${new Date(pass.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
                : ''}
              . The days left are lost, and are not refunded.
            </p>
          ) : null}
          <label className="flex flex-col gap-1 text-xs font-bold text-muted">
            Type delete to confirm
            <input
              className="min-h-10 max-w-48 rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink"
              value={typed}
              autoComplete="off"
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={BTN_PRIMARY_SM}
              disabled={busy || typed.trim().toLowerCase() !== 'delete'}
              onClick={() => void remove()}
            >
              {busy ? 'Deleting…' : 'Delete everything'}
            </button>
            <button
              type="button"
              className="inline-flex min-h-10 items-center px-2 text-sm font-bold text-accent-soft-ink underline"
              disabled={busy}
              onClick={() => {
                setAsking(false)
                setTyped('')
              }}
            >
              Keep my account
            </button>
          </div>
        </div>
      ) : null}
    </section>
  )
}
