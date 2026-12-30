import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import { saveDiscoverySettings } from '#/lib/discovery-api'
import type {
  DiscoveryOverview,
  DiscoverySettings,
  SourceName,
} from '#/lib/discovery-api'
import {
  KENYA_BOARDS,
  SOURCES,
  googleJobsNote,
  parseList,
  checkSettings,
  discoveryCopy,
  hourLabel,
  looksFor,
  setCloseTitle,
} from '#/lib/discovery-view'

const FIELD =
  'min-h-11 rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink'

/** How the daily search runs: when, where it looks, and your own words. */
export function SearchSettings({
  settings,
  serpapi,
  closeTitles,
  onSaved,
}: {
  settings: DiscoverySettings
  serpapi: DiscoveryOverview['serpapi']
  closeTitles: readonly string[]
  onSaved: (saved: DiscoverySettings) => void
}) {
  const [draft, setDraft] = useState(settings)
  const [terms, setTerms] = useState(settings.extraTerms.join(', '))
  const [boards, setBoards] = useState(settings.boards.join('\n'))
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone

  const toggle = (name: SourceName, on: boolean) =>
    setDraft((d) => ({
      ...d,
      sources: on
        ? [...d.sources.filter((s) => s !== name), name]
        : d.sources.filter((s) => s !== name),
    }))

  async function save() {
    setSaved(false)
    const checked = checkSettings(draft, terms, boards)
    if (!checked.ok) {
      setError(checked.error)
      return
    }
    setSaving(true)
    setError(null)
    // A source the person cannot see or use is not saved on their behalf.
    const sources = serpapi.available
      ? checked.settings.sources
      : checked.settings.sources.filter((s) => s !== 'serpapi')
    const result = await saveDiscoverySettings({ ...checked.settings, sources })
    setSaving(false)
    if (!result.ok) {
      setError(discoveryCopy(result.code).body)
      return
    }
    setDraft(result.data)
    setSaved(true)
    onSaved(result.data)
  }

  return (
    <form
      className="flex flex-col gap-5 rounded-2xl border border-border bg-surface p-5"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <p className="text-[13px] leading-relaxed text-muted">
        The search looks for the target roles of your tracks and the skills you
        confirmed in your profile. Change those on the{' '}
        <Link to="/profile" className="font-semibold underline">
          Profile page
        </Link>
        . Jobs that break a track’s rules are listed apart, with the reason.
      </p>

      {closeTitles.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold text-ink">
            We also look for these close titles
          </legend>
          <p className="text-[13px] text-faint">
            Companies use different names for the same work. Untick any you do
            not want.
          </p>
          <div className="flex flex-wrap gap-2">
            {closeTitles.map((title) => (
              <label
                key={title}
                className="flex min-h-11 items-center gap-2 rounded-full border border-border-strong px-4 text-sm font-semibold text-ink"
              >
                <input
                  type="checkbox"
                  className="size-4"
                  checked={looksFor(draft.skippedTitles, title)}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      skippedTitles: setCloseTitle(
                        draft.skippedTitles,
                        title,
                        e.target.checked,
                      ),
                    })
                  }
                />
                {title}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-ink">
        <input
          type="checkbox"
          className="size-5"
          checked={draft.enabled}
          onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
        />
        Search for me every day
      </label>

      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
          Search at
          <select
            className={FIELD}
            value={draft.runHour}
            onChange={(e) =>
              setDraft({ ...draft, runHour: Number(e.target.value) })
            }
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {hourLabel(h)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
          Ignore jobs older than
          <select
            className={FIELD}
            value={draft.maxAgeDays}
            onChange={(e) =>
              setDraft({ ...draft, maxAgeDays: Number(e.target.value) })
            }
          >
            {[7, 14, 30, 60].map((d) => (
              <option key={d} value={d}>
                {d} days
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex items-start gap-3 text-sm text-ink">
        <input
          type="checkbox"
          className="mt-1 size-4"
          checked={draft.openToRelocating}
          onChange={(e) =>
            setDraft({ ...draft, openToRelocating: e.target.checked })
          }
        />
        <span>
          <span className="font-semibold">Open to relocating</span>
          <span className="block text-[13px] text-faint">
            Also show jobs abroad that need you to move. Off by default: you see
            jobs where you are, then remote jobs open to you.
          </span>
        </span>
      </label>
      <p className="-mt-3 text-[13px] text-faint">
        Time zone: {draft.timezone}.{' '}
        {device !== draft.timezone && (
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => setDraft({ ...draft, timezone: device })}
          >
            Use this device’s ({device})
          </button>
        )}{' '}
        The search runs when Jobmigo is running at that hour, or the next time
        you start it.
      </p>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold text-ink">
          Where to look
        </legend>
        {SOURCES.map((source) => (
          <label
            key={source.name}
            className="flex min-h-11 items-center gap-3 text-sm text-ink"
          >
            <input
              type="checkbox"
              className="size-5"
              checked={draft.sources.includes(source.name)}
              onChange={(e) => toggle(source.name, e.target.checked)}
            />
            <span>
              <span className="font-semibold">{source.label}</span>{' '}
              <span className="text-faint">{source.note}</span>
            </span>
          </label>
        ))}
        <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
          <input
            type="checkbox"
            className="size-5"
            disabled={!serpapi.available}
            checked={serpapi.available && draft.sources.includes('serpapi')}
            onChange={(e) => toggle('serpapi', e.target.checked)}
          />
          <span>
            <span className="font-semibold">Google Jobs</span>{' '}
            <span className="text-faint">{googleJobsNote(serpapi)}</span>
          </span>
        </label>
      </fieldset>

      <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
        Your own words
        <input
          className={FIELD}
          value={terms}
          onChange={(e) => setTerms(e.target.value)}
          placeholder="payments, fintech, mobile"
        />
        <span className="text-[13px] font-normal text-faint">
          Separate with commas. A job with one of these in its title is
          included.
        </span>
      </label>

      <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
        Company boards to watch
        <textarea
          className={`${FIELD} min-h-24 py-2`}
          value={boards}
          onChange={(e) => setBoards(e.target.value)}
          placeholder={'greenhouse:stripe\nlever:spotify\nashby:ramp'}
        />
        <span className="text-[13px] font-normal text-faint">
          One per line. Use the name in the company’s job board address, for
          example boards.greenhouse.io/stripe is greenhouse:stripe.
        </span>
        <span className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[13px] font-semibold text-ink">
            Companies hiring in Kenya and Africa:
          </span>
          {KENYA_BOARDS.map(({ board, label }) => {
            const has = parseList(boards).some((b) => b.toLowerCase() === board)
            return (
              <button
                key={board}
                type="button"
                disabled={has}
                className="min-h-9 rounded-full border border-border-strong px-3 text-[13px] font-semibold text-ink hover:bg-surface-sunken disabled:opacity-60"
                onClick={() =>
                  setBoards([...parseList(boards), board].join('\n'))
                }
              >
                {has ? `✓ ${label}` : `+ ${label}`}
              </button>
            )
          })}
        </span>
      </label>

      {error !== null && (
        <p role="alert" className="text-sm font-semibold text-[#b42318]">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={BTN_PRIMARY} disabled={saving}>
          {saving ? 'Saving…' : 'Save search settings'}
        </button>
        <span role="status" aria-live="polite" className="text-sm text-muted">
          {saved ? 'Saved.' : ''}
        </span>
        <button
          type="button"
          className={BTN}
          onClick={() => {
            setDraft(settings)
            setTerms(settings.extraTerms.join(', '))
            setBoards(settings.boards.join('\n'))
            setError(null)
            setSaved(false)
          }}
        >
          Undo changes
        </button>
      </div>
    </form>
  )
}
