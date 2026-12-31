import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Migo } from '#/components/Migo'
import { PLAN_TITLE, QUOTA_TITLE } from '#/lib/quota'

export const BTN =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border-strong bg-surface px-5 text-sm font-bold text-ink transition hover:-translate-y-px hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0'
export const BTN_PRIMARY =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-accent-strong bg-accent-strong px-5 text-sm font-bold text-on-fill transition hover:-translate-y-px hover:bg-accent-strong-hover disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0'
/** The same buttons, smaller, for crowded places such as Today. */
export const BTN_SM =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 text-[13px] font-bold text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60'
export const BTN_PRIMARY_SM =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-accent-strong bg-accent-strong px-3.5 text-[13px] font-bold text-on-fill transition hover:bg-accent-strong-hover disabled:cursor-not-allowed disabled:opacity-60'
export const BTN_GHOST =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-3.5 text-sm font-bold text-accent-soft-ink transition hover:bg-accent-wash'

export function MigoSays({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-end gap-3.5">
      <Migo size={72} label="Migo, the Jobmigo mascot" />
      <p className="rounded-[16px_16px_16px_4px] border border-accent-light bg-accent-wash px-4 py-3 text-sm leading-relaxed text-body">
        {children}
      </p>
    </div>
  )
}

/** The calm card used for every problem: says what happened and what to do next. */
export function Problem({
  title,
  body,
  children,
}: {
  title: string
  body: string
  children?: ReactNode
}) {
  const toPasses = title === QUOTA_TITLE || title === PLAN_TITLE
  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-2xl border border-[#e8a9a9] bg-surface p-4"
    >
      <h2 className="font-display text-[17px] font-bold text-ink">{title}</h2>
      <p className="text-[13px] leading-relaxed text-muted">{body}</p>
      {(children || toPasses) && (
        <div className="flex flex-wrap gap-2.5 pt-1">
          {toPasses ? (
            <Link to="/billing" className={BTN_PRIMARY}>
              See the passes
            </Link>
          ) : null}
          {children}
        </div>
      )}
    </div>
  )
}

/** A bar for work whose length we cannot know: no percentage is shown. */
export function Working({ label }: { label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      className="h-2 overflow-hidden rounded-full bg-surface-sunken"
    >
      <div className="indeterminate h-full w-2/5 rounded-full bg-accent" />
    </div>
  )
}
