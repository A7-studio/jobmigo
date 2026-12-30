import { useToday } from '#/lib/use-today'

/** How many things wait on Today, on its place in the menu. The same list, not another. */
export function TodayCount() {
  const count = useToday().cards?.length ?? 0
  if (count === 0) return null
  return (
    <span className="grid min-w-5 place-items-center rounded-full bg-accent-strong px-1 text-[11px] leading-5 font-bold text-on-fill max-md:absolute max-md:top-0.5 max-md:left-1/2 max-md:ml-2 md:ml-auto">
      <span aria-hidden="true">{count > 9 ? '9+' : count}</span>
      <span className="sr-only">{count} waiting</span>
    </span>
  )
}
