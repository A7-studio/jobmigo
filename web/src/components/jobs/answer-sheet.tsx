import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { answersFor, letterText } from '#/lib/answers'
import { getDetails } from '#/lib/extension-api'
import type { KitVersion } from '#/lib/jobs-api'
import { value } from '#/lib/use-today'

/** The saved application details, shared by every part of the app that shows them. */
export const useDetails = () =>
  useQuery({
    queryKey: ['application-details'],
    queryFn: () => value(getDetails()),
    retry: false,
    staleTime: 60_000,
  })

/** Answers a form may ask for: tap one to copy it. */
export function AnswerSheet({
  documents,
}: {
  documents: readonly KitVersion[]
}) {
  const details = useDetails()
  const [copied, setCopied] = useState<string | null>(null)
  const letter = documents
    .map((d) => letterText(d.content))
    .find((t) => t !== null)
  // Without the saved details the letter can still be copied.
  const rows = [
    ...(details.data ? answersFor(details.data) : []).map((r) => ({
      ...r,
      shown: r.value,
    })),
    ...(letter
      ? [
          {
            key: 'letter',
            label: 'Letter as text',
            value: letter,
            shown: 'For a form with a box',
          },
        ]
      : []),
  ]
  if (rows.length === 0) return null

  async function copy(key: string, words: string) {
    try {
      await navigator.clipboard.writeText(words)
      setCopied(key)
    } catch {
      setCopied(null)
    }
  }

  return (
    <section aria-labelledby="answers-to-copy">
      <h3 id="answers-to-copy" className="text-sm font-bold text-ink">
        Tap to copy into their form
      </h3>
      <ul>
        {rows.map((row) => (
          <li key={row.key} className="border-b border-border">
            <button
              type="button"
              onClick={() => void copy(row.key, row.value)}
              className="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left hover:bg-surface-muted"
            >
              <span className="min-w-0 text-sm">
                <span className="block text-muted">{row.label}</span>
                <span className="break-words text-ink">{row.shown}</span>
              </span>
              <span
                aria-live="polite"
                className="shrink-0 text-sm font-bold text-accent-soft-ink"
              >
                {copied === row.key ? 'Copied' : 'Copy'}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
