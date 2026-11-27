import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { researchKey } from '#/components/profile/title-research'
import { getResearch, setPick } from '#/lib/title-research-api'
import { researchError } from '#/lib/title-research-view'
import { listTracks } from '#/lib/tracks-api'
import type { OpportunityKind } from '#/lib/opportunity'
import type { Track } from '#/lib/tracks-view'

function Mark({
  track,
  jobId,
  named,
}: {
  track: Track
  jobId: string
  named: boolean
}) {
  const client = useQueryClient()
  const research = useQuery({
    queryKey: researchKey(track.id),
    queryFn: async () => {
      const result = await getResearch(track.id)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
  })
  const change = useMutation({
    mutationFn: async (on: boolean) => {
      const result = await setPick(track.id, jobId, on)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    onSuccess: (data) => client.setQueryData(researchKey(track.id), data),
  })
  if (!research.data) return null
  const marked = research.data.picks.some((pick) => pick.jobId === jobId)
  return (
    <div className="flex flex-col gap-1">
      <label className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-ink">
        <input
          type="checkbox"
          className="size-5"
          checked={marked}
          disabled={change.isPending}
          onChange={(event) => change.mutate(event.target.checked)}
        />
        I could do this job{named ? ` (${track.name})` : ''}
      </label>
      {change.isError && (
        <p role="alert" className="text-xs font-bold text-bad-ink">
          {researchError(change.error.message)}
        </p>
      )}
    </div>
  )
}

/**
 * Marks this job for the study of what such jobs ask for, once per track of its type.
 * It is an extra: with no track, or if it cannot load, nothing is shown.
 */
export function CouldDo({
  jobId,
  kind,
}: {
  jobId: string
  kind: OpportunityKind
}) {
  const tracks = useQuery({
    queryKey: ['tracks'],
    queryFn: async () => {
      const result = await listTracks()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
  })
  const mine = (tracks.data ?? []).filter((track) => track.kind === kind)
  if (mine.length === 0) return null
  return (
    <div className="flex flex-wrap gap-x-5">
      {mine.map((track) => (
        <Mark
          key={track.id}
          track={track}
          jobId={jobId}
          named={mine.length > 1}
        />
      ))}
    </div>
  )
}
