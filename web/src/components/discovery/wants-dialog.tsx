import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BTN } from '#/components/cv/parts'
import type { DiscoveryOverview } from '#/lib/discovery-api'
import { checkWant, wantOf } from '#/lib/find'
import { MAX_ROLE_CHARS } from '#/lib/setup-view'
import { patchPreferences } from '#/lib/tracks-api'
import { WORK_MODES, trackCopy } from '#/lib/tracks-view'
import type { Track, WorkMode } from '#/lib/tracks-view'
import { BIG } from './ask'
import { SearchSettings } from './search-settings'

const FIELD =
  'min-h-13 w-full rounded-xl border border-border bg-surface px-4 text-base text-ink'
const chip = (on: boolean) =>
  `inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold ${
    on
      ? 'border-ink bg-ink text-on-fill'
      : 'border-border-strong bg-surface text-ink hover:bg-surface-muted'
  }`

/** The jobs someone wants: what kind, and where. The page searches again once it is saved. */
export function WantsDialog({
  tracks,
  overview,
  onSaved,
  onClose,
}: {
  tracks: readonly Track[]
  overview: DiscoveryOverview | undefined
  onSaved: () => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const client = useQueryClient()
  const [trackId, setTrackId] = useState(tracks.at(0)?.id)
  const track = tracks.find((t) => t.id === trackId)
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-labelledby="wants-title"
      onClose={onClose}
      className="m-auto max-h-dvh w-full max-w-xl overflow-auto bg-bg p-5 text-ink backdrop:bg-black/50 sm:rounded-2xl"
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id="wants-title"
          className="font-display text-2xl font-bold text-ink"
        >
          Jobs you want
        </h2>
        <button
          type="button"
          className={BTN}
          onClick={() => dialog.current?.close()}
        >
          Close
        </button>
      </div>
      {tracks.length > 1 ? (
        <div
          role="group"
          aria-label="Which search"
          className="mt-4 flex flex-wrap gap-2"
        >
          {tracks.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={t.id === trackId}
              className={chip(t.id === trackId)}
              onClick={() => setTrackId(t.id)}
            >
              {t.name}
            </button>
          ))}
        </div>
      ) : null}
      {track ? (
        <WantForm
          key={track.id}
          track={track}
          onDone={() => {
            onSaved()
            dialog.current?.close()
          }}
        />
      ) : null}
      {overview ? (
        <details className="mt-6 border-t border-border pt-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-muted">
            More choices
          </summary>
          <SearchSettings
            settings={overview.settings}
            serpapi={overview.serpapi}
            closeTitles={overview.closeTitles}
            onSaved={() =>
              void client.invalidateQueries({ queryKey: ['discovery'] })
            }
          />
        </details>
      ) : null}
    </dialog>
  )
}

function WantForm({ track, onDone }: { track: Track; onDone: () => void }) {
  const client = useQueryClient()
  const [want, setWant] = useState(() => wantOf(track))
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    const checked = checkWant(want, typed, track)
    if (!checked.ok) {
      setError(checked.error)
      return
    }
    setBusy(true)
    setError(null)
    const saved = await patchPreferences(track.id, checked.change)
    if (!saved.ok) {
      setBusy(false)
      setError(trackCopy(saved.code).body)
      return
    }
    await client.invalidateQueries({ queryKey: ['tracks'] })
    onDone()
  }

  const toggle = (mode: WorkMode) =>
    setWant({
      ...want,
      modes: want.modes.includes(mode)
        ? want.modes.filter((m) => m !== mode)
        : [...want.modes, mode],
    })

  return (
    <form
      className="mt-5 flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <div className="flex flex-col gap-2">
        <label htmlFor="want-role" className="font-bold text-ink">
          What kind of job?
        </label>
        {want.roles.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {want.roles.map((role) => (
              <button
                key={role}
                type="button"
                aria-label={`Remove ${role}`}
                className={BTN}
                onClick={() =>
                  setWant({
                    ...want,
                    roles: want.roles.filter((r) => r !== role),
                  })
                }
              >
                {role}
                <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        ) : null}
        <input
          id="want-role"
          className={FIELD}
          value={typed}
          maxLength={MAX_ROLE_CHARS}
          placeholder={
            want.roles.length > 0 ? 'Add another' : 'For example Accountant'
          }
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="want-place" className="font-bold text-ink">
          Where?
        </label>
        <input
          id="want-place"
          className={FIELD}
          value={want.place}
          placeholder="Your city or country"
          onChange={(event) => setWant({ ...want, place: event.target.value })}
        />
        <div
          role="group"
          aria-label="How you would work"
          className="flex flex-wrap gap-2"
        >
          {WORK_MODES.map((mode) => (
            <button
              key={mode.value}
              type="button"
              aria-pressed={want.modes.includes(mode.value)}
              className={chip(want.modes.includes(mode.value))}
              onClick={() => toggle(mode.value)}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          {error}
        </p>
      ) : null}
      <button type="submit" className={BIG} disabled={busy}>
        {busy ? 'Saving…' : 'Save and search'}
      </button>
    </form>
  )
}
