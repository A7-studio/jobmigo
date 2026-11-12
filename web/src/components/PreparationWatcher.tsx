import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { listPreparations } from '#/lib/prepare-api'
import { useNotifications } from '#/lib/notifications'
import { finishedSince } from '#/lib/prepare-view'

/** Watches the work running in the background and says when a job is ready. */
export function PreparationWatcher() {
  const { notify } = useNotifications()
  const seen = useRef<Map<string, string> | null>(null)

  const list = useQuery({
    queryKey: ['preparations'],
    queryFn: async () => {
      const result = await listPreparations()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
    // Quick while something runs, slow otherwise, and nothing while the tab is hidden.
    refetchInterval: (query) =>
      query.state.data?.some((p) => p.status === 'running') ? 3000 : 10_000,
  })

  useEffect(() => {
    const data = list.data
    if (!data) return
    // The first look only sets the baseline: nothing that finished earlier is announced.
    if (seen.current !== null) {
      for (const note of finishedSince(seen.current, data)) notify(note)
    }
    seen.current = new Map(data.map((p) => [p.jobId, p.status]))
  }, [list.data, notify])

  return null
}
