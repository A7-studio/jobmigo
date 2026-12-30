import type { ReactNode } from 'react'

export const ROW =
  'flex min-h-16 w-full items-center justify-between gap-4 py-2 text-left hover:bg-surface-muted'

/** What a line says: its name, one line about it, and on the right where it stands. */
export function RowText({
  title,
  about,
  note,
}: {
  title: string
  about?: string
  note?: ReactNode
}) {
  return (
    <>
      <span className="min-w-0 break-words">
        <span className="block font-bold text-ink">{title}</span>
        {about ? <span className="text-sm text-muted">{about}</span> : null}
      </span>
      {note ? (
        <span className="max-w-[45%] shrink-0 text-right text-sm font-bold text-accent-soft-ink">
          {note}
        </span>
      ) : null}
    </>
  )
}

export function Group({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section aria-label={title}>
      <h2 className="font-sans text-sm font-bold text-muted">{title}</h2>
      <ul className="[&>li]:border-b [&>li]:border-border">{children}</ul>
    </section>
  )
}
