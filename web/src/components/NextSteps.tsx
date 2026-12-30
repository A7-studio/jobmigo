import { Link } from '@tanstack/react-router'
import { Icon } from '#/components/ui/icons'
import { useToday } from '#/lib/use-today'

/** The bell: how many things wait on Today, and the way there. The same list, not another. */
export function NextStepsBell() {
  const count = useToday().cards?.length ?? 0
  return (
    <Link
      to="/today"
      aria-label={
        count === 0
          ? 'Today: nothing waiting'
          : `Today: ${count} ${count === 1 ? 'thing' : 'things'} waiting`
      }
      className="relative grid size-11 place-items-center rounded-full border border-border bg-surface text-ink hover:bg-surface-muted"
    >
      <Icon name="bell" size={20} />
      {count > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-accent-strong px-1 text-[11px] leading-5 font-bold text-on-fill"
        >
          {count > 9 ? '9+' : count}
        </span>
      ) : null}
    </Link>
  )
}
