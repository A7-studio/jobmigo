import { useQuery } from '@tanstack/react-query'
import { getUsage } from '#/lib/usage-api'

/** "3 of 5 fit checks left this month", quietly, next to the work that uses them. */
export function LeftThisMonth({
  workflow,
  noun,
}: {
  workflow: string
  noun: string
}) {
  const usage = useQuery({
    queryKey: ['usage'],
    queryFn: async () => {
      const result = await getUsage()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
    staleTime: 15_000,
  })
  const item = usage.data?.items.find((i) => i.workflow === workflow)
  if (!item) return null
  if (item.limit === 0) {
    return (
      <p className="text-xs font-bold text-muted">
        Your plan does not include {noun}. See Plan and billing.
      </p>
    )
  }
  const left = Math.max(item.limitWhole - item.usedWhole, 0)
  return (
    <p
      className={`text-xs ${left === 0 ? 'font-bold text-bad-ink' : 'text-muted'}`}
    >
      {left} of {item.limitWhole} {noun} left this month
      {usage.data?.plan === 'free' ? '. A pass gives more.' : '.'}
    </p>
  )
}
