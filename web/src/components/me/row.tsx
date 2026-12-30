import type { ReactNode } from 'react'
import { Icon } from '#/components/ui/icons'
import type { IconName } from '#/components/ui/icons'

export const ROW =
  'flex min-h-16 w-full items-center gap-4 px-5 py-2 text-left hover:bg-surface-muted'
export const CARD_BOX = 'rounded-2xl border border-border bg-surface'

/** What a line says: its name, one line about it, and on the right where it stands. */
export function RowText({
  icon,
  title,
  about,
  note,
}: {
  icon: IconName
  title: string
  about?: string
  note?: ReactNode
}) {
  return (
    <>
      <span className="shrink-0 text-accent-soft-ink">
        <Icon name={icon} size={22} />
      </span>
      <span className="min-w-0 flex-1 break-words">
        <span className="block font-bold text-ink">{title}</span>
        {about ? <span className="text-sm text-muted">{about}</span> : null}
      </span>
      {note ? (
        <span className="max-w-[40%] shrink-0 text-right text-sm font-bold text-accent-soft-ink">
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
      <ul
        className={`${CARD_BOX} overflow-hidden [&>li+li]:border-t [&>li]:border-border`}
      >
        {children}
      </ul>
    </section>
  )
}
