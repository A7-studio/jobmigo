import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { getEmailPrefsFn, setEmailPrefsFn } from '#/lib/email-prefs.functions'
import type { EmailPrefs } from '#/lib/email-prefs.functions'

const ROWS: { key: keyof EmailPrefs; title: string; body: string }[] = [
  {
    key: 'digest',
    title: 'Daily jobs email',
    body: 'Each morning the search finds new jobs, a short list of the best.',
  },
  {
    key: 'news',
    title: 'Tips and news',
    body: 'Now and then, for example a week after a pass ends.',
  },
]

/** Which emails a person gets. Receipts, sign-in and pass reminders always go. */
export function EmailPrefsCard() {
  const queryClient = useQueryClient()
  const prefs = useQuery({
    queryKey: ['email-prefs'],
    queryFn: () => getEmailPrefsFn(),
    retry: false,
  })
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')

  async function toggle(key: keyof EmailPrefs, value: boolean) {
    if (!prefs.data) return
    setSaving(true)
    setProblem('')
    try {
      const next = await setEmailPrefsFn({
        data: { ...prefs.data, [key]: value },
      })
      queryClient.setQueryData(['email-prefs'], next)
    } catch {
      setProblem('That did not save. Try again.')
    }
    setSaving(false)
  }

  return (
    <section
      aria-labelledby="emails"
      className="rounded-2xl border border-border bg-surface p-5"
    >
      <h2 id="emails" className="font-display text-lg font-bold text-ink">
        Emails
      </h2>
      <p className="mt-1 text-sm text-muted">
        Receipts, sign-in emails and a reminder before a pass ends always come.
      </p>
      <ul className="mt-3 flex flex-col">
        {ROWS.map((row) => (
          <li
            key={row.key}
            className="border-t border-surface-sunken py-3 first:border-t-0"
          >
            <label className="flex min-h-11 items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-ink">
                  {row.title}
                </span>
                <span className="block text-[13px] text-muted">{row.body}</span>
              </span>
              <input
                type="checkbox"
                className="size-5 shrink-0"
                disabled={!prefs.data || saving}
                checked={prefs.data?.[row.key] ?? true}
                onChange={(e) => void toggle(row.key, e.target.checked)}
              />
            </label>
          </li>
        ))}
      </ul>
      {problem || prefs.isError ? (
        <p role="alert" className="text-sm font-semibold text-alert">
          {problem || 'We could not load your email choices.'}
        </p>
      ) : null}
    </section>
  )
}
