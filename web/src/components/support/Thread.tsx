import type { ThreadMessage } from '#/lib/support-api'

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

/** One conversation: the person's lines and ours, oldest first. */
export function Thread({
  messages,
  you,
}: {
  messages: ThreadMessage[]
  /** Which side is "me" for the reader. */
  you: 'person' | 'staff'
}) {
  return (
    <ul className="mt-3 flex flex-col gap-2">
      {messages.map((m, i) => {
        const mine = (you === 'staff') === m.fromStaff
        return (
          <li
            key={i}
            className={`max-w-[92%] rounded-xl px-3 py-2 text-sm ${
              mine
                ? 'self-end bg-accent-soft text-accent-soft-ink'
                : 'self-start bg-surface-sunken text-ink'
            }`}
          >
            <p className="whitespace-pre-wrap break-words">{m.body}</p>
            <p className="mt-1 text-xs opacity-70">
              {mine ? 'You' : m.fromStaff ? 'Jobmigo' : 'Them'} ·{' '}
              {when(m.createdAt)}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
