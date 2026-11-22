import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import { runDiscovery } from '#/lib/discovery-api'
import { getProfile } from '#/lib/profile-api'
import { useGuest } from '#/lib/useMe'
import {
  CURRENCIES,
  EMPTY_SETUP,
  MAX_ROLES,
  SETUP_TRACK_NAME,
  checkSetup,
  roleSuggestions,
  setupCopy,
} from '#/lib/setup-view'
import type { Currency, SetupForm } from '#/lib/setup-view'
import { createTrack, listTracks, patchPreferences } from '#/lib/tracks-api'
import { Spinner } from '#/components/Spinner'
import type { WorkMode } from '#/lib/tracks-view'

const FIELD =
  'min-h-11 rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink'
const CHIP =
  'inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-semibold'

const MODES: { value: WorkMode; label: string }[] = [
  { value: 'remote', label: 'Remote' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'onsite', label: 'In an office' },
]

/** Three questions, in your words. It sets up the search without ever saying "track". */
export function SetupCard({ onDone }: { onDone: () => void }) {
  const client = useQueryClient()
  const guest = useGuest()
  const [form, setForm] = useState<SetupForm>(EMPTY_SETUP)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: async () => {
      const result = await getProfile()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
  })
  const suggestions = roleSuggestions(profile.data ?? null)

  const toggleRole = (role: string) =>
    setForm((f) => ({
      ...f,
      roles: f.roles.some((r) => r.toLowerCase() === role.toLowerCase())
        ? f.roles.filter((r) => r.toLowerCase() !== role.toLowerCase())
        : [...f.roles, role],
    }))
  const addTyped = () => {
    const role = typed.replace(/\s+/g, ' ').trim()
    if (role === '') return
    if (!form.roles.some((r) => r.toLowerCase() === role.toLowerCase())) {
      setForm((f) => ({ ...f, roles: [...f.roles, role] }))
    }
    setTyped('')
  }
  const toggleMode = (mode: WorkMode) =>
    setForm((f) => ({
      ...f,
      modes: f.modes.includes(mode)
        ? f.modes.filter((m) => m !== mode)
        : [...f.modes, mode],
    }))

  async function save() {
    setError(null)
    // A role still being typed counts: nobody should lose it by not pressing Add.
    const pending = typed.replace(/\s+/g, ' ').trim()
    const roles =
      pending !== '' &&
      !form.roles.some((r) => r.toLowerCase() === pending.toLowerCase())
        ? [...form.roles, pending]
        : form.roles
    const checked = checkSetup({ ...form, roles })
    if (!checked.ok) {
      setError(checked.error)
      return
    }
    setSaving(true)
    const found = await listTracks()
    if (!found.ok) {
      setSaving(false)
      setError(setupCopy(found.code).body)
      return
    }
    // Use a kind-of-work you already have for jobs, so nothing is duplicated.
    let id = found.data.find((t) => t.kind === 'job')?.id
    if (id === undefined) {
      const made = await createTrack(SETUP_TRACK_NAME, 'job')
      if (!made.ok) {
        setSaving(false)
        setError(setupCopy(made.code).body)
        return
      }
      id = made.data.id
    }
    // Only what was answered: a blank must never wipe what the person set before.
    const p = checked.preferences
    const answered: Record<string, unknown> = {
      targetRoles: p.targetRoles,
      workModes: p.workModes,
    }
    if (p.locations.length > 0) {
      answered.locations = p.locations
      answered.eligibility = p.eligibility
    }
    if (p.salaryFloor !== null) {
      answered.salaryFloor = p.salaryFloor
      answered.currency = p.currency
    }
    const saved = await patchPreferences(id, answered)
    setSaving(false)
    if (!saved.ok) {
      setError(setupCopy(saved.code).body)
      return
    }
    await client.invalidateQueries({ queryKey: ['tracks'] })
    onDone()
    // The first search starts now, so there is something to look at in a minute.
    // A guest has no daily search to start.
    if (guest === true) return
    void runDiscovery().then(() => {
      void client.invalidateQueries({ queryKey: ['discovery'] })
      void client.invalidateQueries({ queryKey: ['discovery-matches'] })
    })
  }

  return (
    <section
      aria-labelledby="setup-heading"
      className="mt-6 flex flex-col gap-5 rounded-2xl border border-accent-strong/40 bg-surface p-5"
    >
      <div>
        <h2
          id="setup-heading"
          className="font-display text-xl font-bold tracking-tight text-ink"
        >
          Three quick questions
        </h2>
        <p className="mt-1 text-sm text-muted">
          {guest === true
            ? 'So we know what to check each job against. This takes about 20 seconds, and you can change it any time.'
            : 'Then we start looking for you. This takes about 20 seconds, and you can change it any time.'}
        </p>
      </div>

      <fieldset className="flex flex-col gap-2.5">
        <legend className="text-sm font-bold text-ink">
          1. What kind of work are you looking for?
        </legend>
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {suggestions.map((role) => {
              const on = form.roles.some(
                (r) => r.toLowerCase() === role.toLowerCase(),
              )
              return (
                <button
                  key={role}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleRole(role)}
                  className={`${CHIP} ${
                    on
                      ? 'border-ink bg-ink text-on-fill'
                      : 'border-border-strong bg-surface text-muted hover:bg-surface-muted'
                  }`}
                >
                  {role}
                </button>
              )
            })}
          </div>
        )}
        {form.roles
          .filter(
            (r) =>
              !suggestions.some((s) => s.toLowerCase() === r.toLowerCase()),
          )
          .map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => toggleRole(role)}
              className={`${CHIP} w-fit border-ink bg-ink text-on-fill`}
            >
              {role}
              <span className="sr-only"> (tap to remove)</span>
              <span aria-hidden="true" className="ml-2">
                ×
              </span>
            </button>
          ))}
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={typed}
            aria-label="Another role"
            placeholder={
              suggestions.length > 0
                ? 'Another role, for example Product Designer'
                : 'For example Accountant'
            }
            maxLength={80}
            disabled={form.roles.length >= MAX_ROLES}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addTyped()
              }
            }}
            className={`${FIELD} min-w-0 flex-1`}
          />
          <button type="button" className={BTN} onClick={addTyped}>
            Add
          </button>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2.5">
        <legend className="text-sm font-bold text-ink">
          2. Where would you work?
        </legend>
        <div className="flex flex-wrap gap-2">
          {MODES.map((mode) => {
            const on = form.modes.includes(mode.value)
            return (
              <button
                key={mode.value}
                type="button"
                aria-pressed={on}
                onClick={() => toggleMode(mode.value)}
                className={`${CHIP} ${
                  on
                    ? 'border-ink bg-ink text-on-fill'
                    : 'border-border-strong bg-surface text-muted hover:bg-surface-muted'
                }`}
              >
                {mode.label}
              </button>
            )
          })}
        </div>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-muted">
          Your city or country (optional)
          <input
            type="text"
            value={form.place}
            maxLength={80}
            placeholder="Nairobi, Kenya"
            onChange={(e) => setForm({ ...form, place: e.target.value })}
            className={FIELD}
          />
        </label>
      </fieldset>

      <fieldset className="flex flex-col gap-2.5">
        <legend className="text-sm font-bold text-ink">
          3. What is the least you would accept? (optional)
        </legend>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Currency"
            value={form.currency}
            onChange={(e) =>
              setForm({ ...form, currency: e.target.value as Currency })
            }
            className={FIELD}
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Amount"
            value={form.pay}
            placeholder="1,000"
            onChange={(e) => setForm({ ...form, pay: e.target.value })}
            className={`${FIELD} w-32`}
          />
          <select
            aria-label="Per"
            value={form.per}
            onChange={(e) =>
              setForm({ ...form, per: e.target.value as 'month' | 'year' })
            }
            className={FIELD}
          >
            <option value="month">a month</option>
            <option value="year">a year</option>
          </select>
        </div>
      </fieldset>

      {error !== null && (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          {error}
        </p>
      )}
      <div>
        <button
          type="button"
          className={BTN_PRIMARY}
          disabled={saving}
          onClick={() => void save()}
        >
          {saving ? (
            <span className="inline-flex items-center gap-2">
              <Spinner />
              Setting up…
            </span>
          ) : guest === true ? (
            'Save and continue'
          ) : (
            'Start looking for me'
          )}
        </button>
      </div>
    </section>
  )
}
