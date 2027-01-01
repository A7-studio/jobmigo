import { Link } from '@tanstack/react-router'
import { Tile } from '#/components/discovery/job-card'
import { IconButton } from '#/components/ui/icon-button'
import { STEPS, stepOf } from '#/lib/my-jobs'
import type { JobLine } from '#/lib/my-jobs'

/** One job in the list: who, where, how far it has come, and what comes next. */
export function JobLineRow({
  line,
  shown,
  yours,
  busy,
  onRemove,
}: {
  line: JobLine
  /** Its details are on screen next to the list. */
  shown: boolean
  /** It waits for the person, not for the company. */
  yours: boolean
  busy: boolean
  /** Null when it is already removed. */
  onRemove: (() => void) | null
}) {
  const { job, note } = line
  const step = stepOf(line)
  return (
    <li className="flex items-center gap-1">
      <Link
        to="/jobs"
        search={{ job: job.id }}
        resetScroll={false}
        aria-current={shown ? 'true' : undefined}
        className={`flex min-w-0 flex-1 items-center gap-3.5 rounded-2xl border py-3 lg:px-3 ${
          shown
            ? 'border-accent-strong bg-surface'
            : 'border-transparent hover:bg-surface-muted'
        }`}
      >
        <Tile small company={job.company} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-3">
            <span className="min-w-0 break-words">
              <span className="block leading-snug font-bold text-ink">
                {job.title}
              </span>
              <span className="text-sm text-muted">
                {[job.company, job.location].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span
              className={`max-w-[38%] shrink-0 text-right text-sm font-bold ${yours ? 'text-accent-soft-ink' : 'text-muted'}`}
            >
              {note}
            </span>
          </span>
          <span aria-hidden="true" className="mt-2 grid grid-cols-4 gap-1">
            {STEPS.map((name, i) => (
              <span
                key={name}
                className={`h-1 rounded-full ${i <= step ? 'bg-accent-strong' : 'bg-border-strong'}`}
              />
            ))}
          </span>
        </span>
      </Link>
      {onRemove ? (
        <IconButton
          icon="x"
          label={`Remove ${job.title}${job.company ? `, ${job.company}` : ''}`}
          tip="Remove"
          tone="ghost"
          disabled={busy}
          onClick={onRemove}
        />
      ) : (
        <span aria-hidden="true" className="size-11 shrink-0" />
      )}
    </li>
  )
}
