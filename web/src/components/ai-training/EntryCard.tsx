import { useState } from 'react'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import { IconButton, IconLink } from '#/components/ui/icon-button'
import {
  KENYA_LABELS,
  STATUS_LABELS,
  isInterviewed,
  isOver,
} from '#/lib/ai-training'
import type { Entry, Status } from '#/lib/ai-training'

const CHIP: Partial<Record<Status, string>> = {
  assessment_pending: 'bg-warn-bg text-warn-ink',
  interview_invited: 'bg-warn-bg text-warn-ink',
  assessment_failed: 'bg-surface-muted text-bad-ink',
}

export const shortDay = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })

function facts(entry: Entry): string {
  const interview = isInterviewed(entry)
    ? entry.interviewedOn
      ? `Interviewed ${shortDay(entry.interviewedOn)}`
      : 'Interviewed'
    : 'Not interviewed'
  return [
    entry.pay,
    entry.appliedOn ? `Applied ${shortDay(entry.appliedOn)}` : '',
    interview,
    entry.lastContactOn ? `Last heard ${shortDay(entry.lastContactOn)}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

export function EntryCard({
  entry,
  today,
  busy,
  onEdit,
  onDelete,
}: {
  entry: Entry
  /** Today as YYYY-MM-DD, to say when a next step is late. */
  today: string
  busy: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  const [asking, setAsking] = useState(false)
  const name = entry.role ? `${entry.platform}, ${entry.role}` : entry.platform
  const late =
    !isOver(entry) && entry.nextStepOn !== null && entry.nextStepOn < today
  const assessmentLate =
    !isOver(entry) &&
    entry.assessmentDueOn !== null &&
    entry.assessmentDueOn < today

  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="break-words font-display text-lg font-bold text-ink">
            {entry.platform}
          </h2>
          {entry.role ? (
            <p className="break-words text-sm text-muted">{entry.role}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {entry.tier ? <TierChip tier={entry.tier} /> : null}
          <span
            className={`rounded-full px-3 py-1.5 text-xs font-extrabold ${CHIP[entry.status] ?? 'bg-surface-muted text-ink'}`}
          >
            {STATUS_LABELS[entry.status]}
          </span>
        </div>
      </div>
      {entry.kenya !== 'unknown' ? (
        <p
          className={`text-xs font-bold ${entry.kenya === 'no' ? 'text-bad-ink' : 'text-faint'}`}
        >
          {KENYA_LABELS[entry.kenya]}
        </p>
      ) : null}
      <p className="break-words text-xs font-bold text-faint">{facts(entry)}</p>
      {entry.nextStep || entry.nextStepOn ? (
        <p className="break-words text-sm text-ink">
          <span className="font-bold">Next: </span>
          {entry.nextStep || 'Check in'}
          {entry.nextStepOn ? ` by ${shortDay(entry.nextStepOn)}` : ''}
          {late ? (
            <span className="font-bold text-bad-ink"> (overdue)</span>
          ) : null}
        </p>
      ) : null}
      {entry.assessmentDueOn && !isOver(entry) ? (
        <p className="text-sm text-ink">
          <span className="font-bold">Assessment due </span>
          {shortDay(entry.assessmentDueOn)}
          {assessmentLate ? (
            <span className="font-bold text-bad-ink"> (overdue)</span>
          ) : null}
        </p>
      ) : null}
      {entry.notes ? (
        <details className="text-sm text-muted">
          <summary className="min-h-11 cursor-pointer content-center font-bold">
            Notes
          </summary>
          <p className="whitespace-pre-wrap break-words">{entry.notes}</p>
        </details>
      ) : null}
      {asking ? (
        <div
          role="group"
          aria-label={`Delete ${name}?`}
          className="flex flex-wrap items-center gap-2"
        >
          <span className="text-[13px] font-bold text-bad-ink">
            Delete this entry for good?
          </span>
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy}
            onClick={onDelete}
          >
            Delete
          </button>
          <button
            type="button"
            className={BTN}
            autoFocus
            onClick={() => setAsking(false)}
          >
            Keep
          </button>
        </div>
      ) : (
        <div className="flex justify-end gap-1.5">
          {entry.url ? (
            <IconLink
              icon="external"
              label={`Open ${name}`}
              tip="Open"
              href={entry.url}
              small
            />
          ) : null}
          <IconButton
            icon="pencil"
            label={`Edit ${name}`}
            tip="Edit"
            small
            onClick={onEdit}
          />
          <IconButton
            icon="trash"
            tone="danger"
            label={`Delete ${name}`}
            tip="Delete"
            small
            onClick={() => setAsking(true)}
          />
        </div>
      )}
    </li>
  )
}

/** The tier as a short chip: "Tier B". */
export function TierChip({ tier }: { tier: string }) {
  return (
    <span className="rounded-full border border-border px-2.5 py-1 text-xs font-extrabold text-ink">
      Tier {tier}
    </span>
  )
}
