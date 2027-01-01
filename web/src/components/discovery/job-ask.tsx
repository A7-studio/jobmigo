import type { Ref } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { getJobEvaluations, setJobStatus } from '#/lib/jobs-api'
import { startPreparation } from '#/lib/prepare-api'
import type { Undo } from '#/lib/put-back'
import type { JobCard } from '#/lib/today'
import { value } from '#/lib/use-today'
import { Ask, BIG, Quiet, YesNo } from './ask'
import { ReadyCard, SentCard } from './ready-card'

export type Answer = (
  save: () => Promise<boolean>,
  said: string,
  back?: Undo,
) => void

/** The one question a job waits on. Today and My jobs ask it the same way. */
export function JobAsk({
  card,
  busy,
  heading,
  answer,
  onSent,
  onLater,
}: {
  card: JobCard
  busy: boolean
  heading?: Ref<HTMLHeadingElement>
  answer: Answer
  onSent: () => void
  onLater: (() => void) | null
}) {
  const { job } = card
  if (card.kind === 'sent') {
    return <SentCard job={job} heading={heading} onSent={onSent} />
  }
  const { trackId, status } = card.prepared
  const remove = (said: string) =>
    answer(async () => (await setJobStatus(job.id, 'dismissed')).ok, said, {
      text: 'Put back.',
      back: async () => (await setJobStatus(job.id, 'saved')).ok,
    })
  if (card.kind === 'ready') {
    return (
      <ReadyCard
        job={job}
        trackId={trackId}
        heading={heading}
        onLater={onLater}
        onRemove={() => remove('Removed.')}
      />
    )
  }
  const write = (anyway: boolean) =>
    answer(
      async () => (await startPreparation(job.id, { trackId, anyway })).ok,
      'Writing your CV. We bring it back when it is ready.',
    )
  if (card.kind === 'decide') {
    return (
      <Ask job={job} question="Still want this one?" heading={heading}>
        <WhyStretch jobId={job.id} trackId={trackId} />
        <YesNo
          busy={busy}
          onYes={() => write(true)}
          onNo={() => remove('Removed.')}
        />
      </Ask>
    )
  }
  const profile = status === 'needs_profile'
  return (
    <Ask
      job={job}
      question={profile ? 'Is your profile right?' : 'This CV did not finish'}
      heading={heading}
    >
      <p className="text-ink">
        {profile
          ? 'We write this CV from it, so check it first.'
          : 'Something stopped us. Nothing was lost.'}
      </p>
      {profile ? (
        <Link to="/profile" className={BIG}>
          Check my profile
        </Link>
      ) : (
        <button
          type="button"
          className={BIG}
          disabled={busy}
          onClick={() => write(false)}
        >
          Try again
        </button>
      )}
      {onLater ? <Quiet onClick={onLater}>Not now</Quiet> : null}
    </Ask>
  )
}

/** Why the fit check stopped to ask, in one or two plain lines. */
function WhyStretch({ jobId, trackId }: { jobId: string; trackId: string }) {
  const fit = useQuery({
    queryKey: ['fit-evaluations', jobId],
    queryFn: () => value(getJobEvaluations(jobId)),
    retry: false,
  })
  const found = fit.data?.find((e) => e.trackId === trackId)
  return (
    <div className="text-ink">
      <p>
        {found?.mainGap
          ? `They ask for ${found.mainGap.need}, and your profile does not show it.`
          : 'It asks for more than your profile shows.'}
      </p>
      <p className="mt-1">If you still want it, we write the CV.</p>
    </div>
  )
}
