import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { AddJob } from '#/components/jobs/add-job'
import { Icon } from '#/components/ui/icons'
import { needsSetup } from '#/lib/setup-view'
import { listTracks } from '#/lib/tracks-api'
import { useGuest } from '#/lib/useMe'
import { SetupCard } from './setup-card'

/** First-time setup (Today asks it in its own way), and one quiet row to add a job by link. */
export function TodayQueue({ setup = true }: { setup?: boolean }) {
  const navigate = useNavigate()
  const guest = useGuest()
  const [reset, setReset] = useState(0)
  const [welcomed, setWelcomed] = useState(false)
  const [showWelcome, setShowWelcome] = useState(false)

  // The welcome note is for the first minute, while the first search runs.
  useEffect(() => {
    if (!showWelcome) return
    const timer = window.setTimeout(() => setShowWelcome(false), 90_000)
    return () => window.clearTimeout(timer)
  }, [showWelcome])

  const tracks = useQuery({
    queryKey: ['tracks'],
    queryFn: async () => {
      const result = await listTracks()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
  })

  return (
    <div className="mt-4 flex flex-col gap-4">
      {setup && tracks.isSuccess && needsSetup(tracks.data) && !welcomed ? (
        <SetupCard
          onDone={() => {
            setWelcomed(true)
            setShowWelcome(true)
          }}
        />
      ) : null}
      {welcomed && showWelcome ? (
        <p
          role="status"
          className="rounded-2xl bg-good-bg p-4 text-sm font-semibold text-good-ink"
        >
          {guest === true
            ? 'Saved. Next, add your CV, then paste a job link to see how well you fit.'
            : 'All set. We are searching now. Jobs that fit will appear in a minute.'}
        </p>
      ) : null}
      {/* A guest has no daily list, so pasting a link is their main thing to do. */}
      <details
        open={guest === true}
        className="group rounded-2xl border border-border bg-surface"
      >
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 text-sm text-muted [&::-webkit-details-marker]:hidden">
          <Icon name="plus" size={18} />
          <span>
            <span className="font-bold text-ink">Found a job elsewhere?</span>{' '}
            Paste its link and we check your fit.
          </span>
        </summary>
        <div className="border-t border-border p-4">
          <AddJob
            key={reset}
            onUnauthorized={() => void navigate({ to: '/sign-in' })}
            onClose={() => setReset((n) => n + 1)}
            onSaved={(job) =>
              void navigate({ to: '/jobs/$jobId', params: { jobId: job.id } })
            }
          />
        </div>
      </details>
    </div>
  )
}
