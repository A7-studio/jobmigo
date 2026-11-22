import { Link } from '@tanstack/react-router'
import { BTN_PRIMARY_SM } from '#/components/cv/parts'
import { useGuest } from '#/lib/useMe'

/** What a guest sees on every page: what they are using, and the way to keep it. */
export function GuestBanner() {
  const guest = useGuest()
  if (guest !== true) return null
  return (
    <div
      role="region"
      aria-label="You are trying Jobmigo as a guest"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-accent-soft px-4 py-3 max-md:py-2"
    >
      <p className="min-w-0 flex-[1_1_18rem] text-sm text-accent-soft-ink">
        <span className="font-bold">You are trying Jobmigo as a guest.</span>{' '}
        Your work is kept for a day.
        {/* On phones the header's "Save my work" carries the rest, to keep the page in view. */}
        <span className="max-md:hidden">
          {' '}
          Create a free account to keep it and to get your CV and cover letter.
        </span>
      </p>
      <Link to="/sign-up" className={`${BTN_PRIMARY_SM} max-md:hidden`}>
        Create a free account
      </Link>
    </div>
  )
}

/** A card for what needs an account, shown where the feature would be. */
export function NeedsAccount({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5">
      <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
      <div className="text-sm text-muted">{children}</div>
      <Link to="/sign-up" className={BTN_PRIMARY_SM + ' self-start'}>
        Create a free account
      </Link>
    </div>
  )
}
