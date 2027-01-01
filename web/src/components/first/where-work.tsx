import { useState } from 'react'
import type { Ref } from 'react'
import { Ask, BIG } from '#/components/discovery/ask'
import { PLACES, checkWhere, homeFor, placeLabel } from '#/lib/first-visit'
import type { Place } from '#/lib/first-visit'

const FIELD =
  'min-h-13 w-full rounded-xl border border-border bg-surface px-4 text-base font-normal text-ink'
const LABEL = 'flex flex-col gap-1.5 text-sm font-bold text-ink'

/** Pick places, then see jobs. What we already know is filled in and can be changed. */
export function WhereWork({
  heading,
  suggested,
  busy,
  guest,
  onSave,
}: {
  heading: Ref<HTMLHeadingElement>
  /** The jobs on their CV, newest first. */
  suggested: readonly string[]
  busy: boolean
  guest: boolean
  onSave: (change: Record<string, unknown>) => void
}) {
  const [roles, setRoles] = useState(() => suggested.slice(0, 2).join(', '))
  const [home, setHome] = useState(() =>
    homeFor(Intl.DateTimeFormat().resolvedOptions().timeZone),
  )
  // Open when something is missing: then it has to be asked.
  const [changing, setChanging] = useState(roles === '' || home === '')
  const [places, setPlaces] = useState<readonly Place[]>([])
  const [abroad, setAbroad] = useState('')
  const [error, setError] = useState<string | null>(null)

  const toggle = (place: Place) => {
    setError(null)
    setPlaces((old) =>
      old.includes(place) ? old.filter((p) => p !== place) : [...old, place],
    )
  }

  return (
    <Ask about="3 of 3" question="Where can you work?" heading={heading}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          const checked = checkWhere({ roles, home, places, abroad })
          if (checked.ok) onSave(checked.change)
          else setError(checked.error)
        }}
      >
        <p className="text-ink">Pick as many as you like.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {PLACES.map((place) => {
            const on = places.includes(place)
            return (
              <button
                key={place}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(place)}
                className={`min-h-14 rounded-full border px-4 font-bold ${
                  on
                    ? 'border-ink bg-ink text-on-fill'
                    : 'border-border-strong bg-surface text-ink hover:bg-surface-muted'
                }`}
              >
                {on ? <span aria-hidden="true">✓ </span> : null}
                {placeLabel(place, home)}
              </button>
            )
          })}
        </div>
        {places.includes('abroad') ? (
          <label className={LABEL}>
            Which countries?
            <input
              className={FIELD}
              value={abroad}
              maxLength={300}
              placeholder="For example: Uganda, Tanzania"
              onChange={(event) => setAbroad(event.target.value)}
            />
          </label>
        ) : null}
        {changing ? (
          <>
            <label className={LABEL}>
              What job do you want?
              <input
                className={FIELD}
                value={roles}
                maxLength={400}
                placeholder="For example: accountant, payroll officer"
                onChange={(event) => setRoles(event.target.value)}
              />
            </label>
            <label className={LABEL}>
              Where do you live?
              <input
                className={FIELD}
                value={home}
                maxLength={80}
                placeholder="For example: Nairobi, Kenya"
                onChange={(event) => setHome(event.target.value)}
              />
            </label>
          </>
        ) : (
          <p className="text-sm text-muted">
            We look for <strong className="text-ink">{roles}</strong> jobs, for
            someone in <strong className="text-ink">{home}</strong>.{' '}
            <button
              type="button"
              className="min-h-11 font-bold text-ink underline"
              onClick={() => setChanging(true)}
            >
              Change
            </button>
          </p>
        )}
        {error ? (
          <p role="alert" className="text-sm font-bold text-bad-ink">
            {error}
          </p>
        ) : null}
        <button type="submit" className={BIG} disabled={busy}>
          {busy ? 'Saving…' : guest ? 'Check my fit for a job' : 'Show me jobs'}
        </button>
      </form>
    </Ask>
  )
}
