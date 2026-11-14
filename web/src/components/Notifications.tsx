import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Migo } from '#/components/Migo'
import { useNotifications } from '#/lib/notifications'
import type { Note } from '#/lib/prepare-view'

const SHOW_FOR_MS = 12_000

const TONE: Record<Note['tone'], string> = {
  good: 'border-good-ink/40',
  ask: 'border-accent-strong/50',
  bad: 'border-bad-ink/40',
}

function Toast({
  id,
  note,
  onClose,
}: {
  id: number
  note: Note
  onClose: (id: number) => void
}) {
  // Hovering or focusing a message keeps it, so a link under the pointer or the keyboard
  // does not vanish just as it is reached.
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (held) return
    const timer = setTimeout(() => onClose(id), SHOW_FOR_MS)
    return () => clearTimeout(timer)
  }, [id, onClose, held])

  return (
    <li
      role={note.tone === 'bad' ? 'alert' : 'status'}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={`toast-in pointer-events-auto flex items-start gap-3 rounded-2xl border bg-surface p-3.5 shadow-lg ${TONE[note.tone]}`}
    >
      <Migo size={32} joy={note.tone === 'good'} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-ink">{note.text}</p>
        {note.jobId !== undefined ? (
          <Link
            to="/jobs/$jobId"
            params={{ jobId: note.jobId }}
            onClick={() => onClose(id)}
            className="mt-1 inline-flex min-h-8 items-center text-sm font-bold text-accent-soft-ink underline"
          >
            {note.tone === 'good' ? 'Review it' : 'Open it'}
          </Link>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => onClose(id)}
        aria-label="Dismiss this message"
        className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-muted"
      >
        <span aria-hidden="true">×</span>
      </button>
    </li>
  )
}

/** The corner stack. It never takes focus and never blocks the page. */
export function Notifications() {
  const { notes, dismiss } = useNotifications()
  return (
    <ul
      aria-label="Messages"
      className="pointer-events-none fixed top-4 right-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2"
    >
      {notes.map((n) => (
        <Toast key={n.id} id={n.id} note={n} onClose={dismiss} />
      ))}
    </ul>
  )
}
