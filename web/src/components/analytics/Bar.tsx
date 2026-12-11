/** One labelled progress bar: the words say the numbers, the bar only shows them. */
export function Bar({
  label,
  value,
  target,
}: {
  label: string
  value: number
  target: number
}) {
  const percent =
    target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0
  return (
    <div>
      <div className="flex justify-between gap-3 text-sm text-ink">
        <span>{label}</span>
        <span className="font-semibold">
          {value} of {target}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={Math.min(value, target)}
        className="mt-1 h-2 overflow-hidden rounded-full bg-surface-sunken"
      >
        <div
          className="h-full rounded-full bg-accent-strong"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}
