import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { getApplyQueue, readyLine, startable } from '#/lib/apply-queue'

export function useApplyQueue() {
  return useQuery({
    queryKey: ['apply-queue'],
    queryFn: async () => {
      const result = await getApplyQueue()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
  })
}

/** On My jobs: how many jobs are ready, and the way into the queue. */
export function ApplyQueueCard() {
  const queue = useApplyQueue()
  const count = startable(queue.data ?? []).length
  if (!queue.data?.length) return null
  return (
    <section
      aria-labelledby="apply-queue-card"
      className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4"
    >
      <div>
        <h2 id="apply-queue-card" className="font-bold text-ink">
          {count > 0 ? readyLine(count) : 'Your CVs need a quick fix'}
        </h2>
        <p className="text-sm text-muted">
          {count > 0
            ? 'Go through them one by one. You check and submit each form.'
            : 'Some statements need you before these jobs can be applied to.'}
        </p>
      </div>
      <Link
        to="/apply"
        className="inline-flex min-h-11 items-center rounded-full bg-accent-strong px-5 font-bold text-on-fill hover:bg-accent-strong-hover"
      >
        Open the queue
      </Link>
    </section>
  )
}
