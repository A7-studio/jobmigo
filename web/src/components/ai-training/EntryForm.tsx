import { useState } from 'react'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import {
  KENYA,
  KENYA_LABELS,
  STATUSES,
  STATUS_LABELS,
  TIERS,
  TIER_LABELS,
} from '#/lib/ai-training'
import type { EntryInput, Kenya, Status, Tier } from '#/lib/ai-training'
import { STARTER_LIST } from '#/lib/ai-training-import'

const FIELD =
  'min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm font-normal text-ink'
const LABEL = 'flex flex-col gap-1.5 text-sm font-bold text-ink'

const BLANK: EntryInput = {
  platform: '',
  role: '',
  status: 'not_applied',
  url: '',
  pay: '',
  nextStep: '',
  nextStepOn: null,
  appliedOn: null,
  interviewedOn: null,
  notes: '',
  tier: null,
  kenya: 'unknown',
  lastContactOn: null,
  assessmentDueOn: null,
}

type TextKey = 'platform' | 'role' | 'url' | 'pay' | 'nextStep'
type DateKey =
  | 'nextStepOn'
  | 'appliedOn'
  | 'interviewedOn'
  | 'lastContactOn'
  | 'assessmentDueOn'

export function EntryForm({
  title,
  initial = BLANK,
  busy,
  problem,
  onSave,
  onCancel,
}: {
  title: string
  initial?: EntryInput
  busy: boolean
  problem: string | null
  onSave: (entry: EntryInput) => void
  onCancel: () => void
}) {
  const [entry, setEntry] = useState<EntryInput>(initial)
  const set = (patch: Partial<EntryInput>) =>
    setEntry((current) => ({ ...current, ...patch }))

  const text = (
    key: TextKey,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <label className={LABEL}>
      {label}
      <input
        className={FIELD}
        value={entry[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        {...props}
      />
    </label>
  )
  const date = (key: DateKey, label: string) => (
    <label className={LABEL}>
      {label}
      <input
        type="date"
        className={FIELD}
        value={entry[key] ?? ''}
        onChange={(e) => set({ [key]: e.target.value || null })}
      />
    </label>
  )

  return (
    <form
      aria-label={title}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5"
      onSubmit={(event) => {
        event.preventDefault()
        onSave(entry)
      }}
    >
      <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {text('platform', 'Platform', {
          required: true,
          maxLength: 80,
          list: 'ai-platforms',
          autoFocus: true,
        })}
        {text('role', 'Role (optional)', { maxLength: 160 })}
        <label className={LABEL}>
          Status
          <select
            className={FIELD}
            value={entry.status}
            onChange={(e) => set({ status: e.target.value as Status })}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          Tier
          <select
            className={FIELD}
            value={entry.tier ?? ''}
            onChange={(e) =>
              set({
                tier: e.target.value === '' ? null : (e.target.value as Tier),
              })
            }
          >
            <option value="">No tier</option>
            {TIERS.map((t) => (
              <option key={t} value={t}>
                {TIER_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          Kenya
          <select
            className={FIELD}
            value={entry.kenya}
            onChange={(e) => set({ kenya: e.target.value as Kenya })}
          >
            {KENYA.map((k) => (
              <option key={k} value={k}>
                {KENYA_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        {text('pay', 'Pay', { maxLength: 120, placeholder: '$50-100/hr' })}
        {text('nextStep', 'Next step', { maxLength: 300 })}
        {date('nextStepOn', 'Next step by')}
        {date('appliedOn', 'Applied on')}
        {date('interviewedOn', 'Interviewed on')}
        {date('assessmentDueOn', 'Assessment due')}
        {date('lastContactOn', 'Last heard from them')}
      </div>
      {text('url', 'Link (sign-up page or dashboard)', {
        type: 'url',
        maxLength: 500,
        placeholder: 'https://',
      })}
      <label className={LABEL}>
        Notes
        <textarea
          className={`${FIELD} min-h-24 py-2`}
          maxLength={4000}
          value={entry.notes}
          onChange={(e) => set({ notes: e.target.value })}
        />
      </label>
      <datalist id="ai-platforms">
        {STARTER_LIST.map((p) => (
          <option key={p.platform} value={p.platform} />
        ))}
      </datalist>
      {problem ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          {problem}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" className={BTN_PRIMARY} disabled={busy}>
          {busy ? 'Saving' : 'Save'}
        </button>
        <button type="button" className={BTN} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
