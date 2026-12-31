import { trackJob } from './jobs-api'
import type { Job } from './jobs-api'

export type Undo = { text: string; back: () => Promise<boolean> } | null

/** Put jobs back exactly as they were. */
export const putBack = (jobs: readonly Job[]): Undo => ({
  text: 'Put back.',
  back: async () => {
    const results = await Promise.all(
      jobs.map((job) =>
        trackJob(job.id, {
          stage: job.stage,
          outcome: job.outcome,
          followUpOn: job.followUpOn,
          // News of an interview also marks them as having replied.
          replied: job.repliedAt !== null,
        }),
      ),
    )
    return results.every((r) => r.ok)
  },
})
