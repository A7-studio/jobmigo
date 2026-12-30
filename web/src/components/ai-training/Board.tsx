import { COLUMNS, dueOn, inColumn, isOver } from '#/lib/ai-training'
import type { Entry } from '#/lib/ai-training'
import { TierChip, shortDay } from './EntryCard'

/** The tracker as columns by stage. A card opens the entry for editing. */
export function Board({
  entries,
  today,
  onOpen,
}: {
  entries: readonly Entry[]
  today: string
  onOpen: (id: string) => void
}) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2">
      <ol className="flex gap-3" aria-label="Stages">
        {COLUMNS.map((column) => {
          const items = inColumn(entries, column)
          return (
            <li
              key={column.key}
              className="flex w-60 shrink-0 flex-col gap-2 rounded-2xl bg-surface-muted p-3"
            >
              <h2 className="flex items-baseline justify-between text-sm font-extrabold text-ink">
                {column.label}
                <span className="text-xs font-bold text-faint">
                  {items.length}
                </span>
              </h2>
              {items.length === 0 ? (
                <p className="text-xs text-faint">None</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {items.map((entry) => (
                    <BoardCard
                      key={entry.id}
                      entry={entry}
                      today={today}
                      onOpen={() => onOpen(entry.id)}
                    />
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function BoardCard({
  entry,
  today,
  onOpen,
}: {
  entry: Entry
  today: string
  onOpen: () => void
}) {
  const due = dueOn(entry)
  const late = !isOver(entry) && due !== null && due < today
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Edit ${entry.platform}${entry.role ? `, ${entry.role}` : ''}`}
        className="flex min-h-11 w-full flex-col gap-1 rounded-xl border border-border bg-surface p-3 text-left hover:border-ink"
      >
        <span className="flex w-full items-start justify-between gap-2">
          <span className="min-w-0 break-words text-sm font-bold text-ink">
            {entry.platform}
          </span>
          {entry.tier ? <TierChip tier={entry.tier} /> : null}
        </span>
        {entry.role ? (
          <span className="break-words text-xs text-muted">{entry.role}</span>
        ) : null}
        {entry.nextStep ? (
          <span className="break-words text-xs text-ink">{entry.nextStep}</span>
        ) : null}
        {due ? (
          <span
            className={`text-xs font-bold ${late ? 'text-bad-ink' : 'text-faint'}`}
          >
            {late ? 'Overdue: ' : 'By '}
            {shortDay(due)}
          </span>
        ) : null}
        {entry.kenya === 'no' ? (
          <span className="text-xs font-bold text-bad-ink">Not in Kenya</span>
        ) : null}
      </button>
    </li>
  )
}
