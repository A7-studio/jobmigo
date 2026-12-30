import { useState } from 'react'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import { MAX_IMPORT, STARTER_LIST, parseList } from '#/lib/ai-training-import'
import type { ImportRow } from '#/lib/ai-training-import'
import type { ImportResult } from '#/lib/ai-training-api'

const FIELD =
  'min-h-40 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink'

/** Paste a list, see what it becomes, then add it. Names already tracked are skipped. */
export function ImportPanel({
  busy,
  result,
  failed,
  onImport,
  onClose,
}: {
  busy: boolean
  result: ImportResult | null
  failed: boolean
  onImport: (rows: ImportRow[]) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const rows = parseList(text)
  const tooMany = rows.length > MAX_IMPORT

  return (
    <section
      aria-labelledby="import-title"
      className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5"
    >
      <h2 id="import-title" className="font-display text-lg font-bold text-ink">
        Add many platforms
      </h2>
      <div className="flex flex-col gap-2 rounded-xl bg-surface-muted p-4">
        <p className="text-sm text-ink">
          <span className="font-bold">The sorted list: </span>
          {STARTER_LIST.length} platforms in tiers A, B and C from your 29
          December list. Tier D is left out. Names you already track keep their
          details; they only get a tier if they have none.
        </p>
        <div>
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy}
            onClick={() => onImport([...STARTER_LIST])}
          >
            Add the sorted list
          </button>
        </div>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
        Or paste your own, one platform per line
        <span className="text-xs font-normal text-faint">
          A name, a link, or both. Add a tier after a comma: "Mercor, B,
          https://mercor.com".
        </span>
        <textarea
          className={FIELD}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {rows.length > 0 ? (
        <details className="text-sm text-muted">
          <summary className="min-h-11 cursor-pointer content-center font-bold">
            {rows.length} {rows.length === 1 ? 'platform' : 'platforms'} found
          </summary>
          <ul className="mt-1 flex flex-col gap-1">
            {rows.map((r) => (
              <li key={r.platform} className="break-words">
                {r.platform}
                {r.tier ? `, tier ${r.tier}` : ''}
                {r.url ? ` (${r.url})` : ''}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {tooMany ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          That is more than {MAX_IMPORT}. Split it in two.
        </p>
      ) : null}
      {result ? (
        <p role="status" className="text-sm font-bold text-ink">
          Added {result.added}. Gave a tier to {result.tiered}. Skipped{' '}
          {result.skipped} already tracked.
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          That did not save. Try again.
        </p>
      ) : null}
      <div className="flex gap-2">
        <button
          type="button"
          className={BTN_PRIMARY}
          disabled={busy || rows.length === 0 || tooMany}
          onClick={() => onImport(rows)}
        >
          {busy ? 'Adding' : `Add ${rows.length || ''}`.trim()}
        </button>
        <button type="button" className={BTN} onClick={onClose}>
          Close
        </button>
      </div>
    </section>
  )
}
