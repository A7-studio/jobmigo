import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { BTN } from '#/components/cv/parts'
import { saveTargets } from '#/lib/analytics-api'
import type { Targets } from '#/lib/analytics-api'

const FIELD =
  'min-h-11 w-24 rounded-lg border border-border bg-surface px-3 text-sm text-ink'

const LIMITS = { foundPerWeek: 200, sentPerWeekday: 50, goalTotal: 1000 }

/** Edit the weekly targets. Nothing is saved until the button is pressed. */
export function TargetsForm({ targets }: { targets: Targets }) {
  const client = useQueryClient()
  const [draft, setDraft] = useState<Record<keyof Targets, string>>({
    foundPerWeek: String(targets.foundPerWeek),
    sentPerWeekday: String(targets.sentPerWeekday),
    goalTotal: String(targets.goalTotal),
  })
  const parsed = {
    foundPerWeek: Number(draft.foundPerWeek),
    sentPerWeekday: Number(draft.sentPerWeekday),
    goalTotal: Number(draft.goalTotal),
  }
  const valid = (Object.keys(LIMITS) as (keyof Targets)[]).every(
    (key) =>
      Number.isInteger(parsed[key]) &&
      parsed[key] >= 1 &&
      parsed[key] <= LIMITS[key],
  )
  const save = useMutation({
    mutationFn: async () => {
      const result = await saveTargets(parsed)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['analytics'] }),
  })

  const field = (key: keyof Targets, label: string) => (
    <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={LIMITS[key]}
        className={`${FIELD} font-normal`}
        value={draft[key]}
        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
      />
    </label>
  )

  return (
    <div className="flex flex-wrap items-end gap-4">
      {field('foundPerWeek', 'Found per week')}
      {field('sentPerWeekday', 'Sent per weekday')}
      {field('goalTotal', 'Goal')}
      <button
        type="button"
        className={BTN}
        disabled={!valid || save.isPending}
        onClick={() => save.mutate()}
      >
        {save.isPending ? 'Saving…' : 'Save targets'}
      </button>
      {save.isSuccess ? (
        <span role="status" className="text-sm font-bold text-ink">
          Saved.
        </span>
      ) : null}
      {save.isError ? (
        <span role="alert" className="text-sm text-bad-ink">
          Not saved. Check the numbers and try again.
        </span>
      ) : null}
    </div>
  )
}
