import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LeftThisMonth } from '#/components/LeftThisMonth'
import { BTN_GHOST, BTN_PRIMARY, Problem } from '#/components/cv/parts'
import { getResearch, setPick, startResearch } from '#/lib/title-research-api'
import {
  COVERAGE,
  caution,
  inPostings,
  researchError,
  studyAction,
} from '#/lib/title-research-view'
import type { Coverage, Source, TitleResearch } from '#/lib/title-research-view'

const TONE: Record<Coverage, string> = {
  covered: 'bg-good-bg text-good-ink',
  unconfirmed: 'bg-accent-soft text-accent-soft-ink',
  gap: 'bg-surface-sunken text-bad-ink',
}

export const researchKey = (trackId: string) => ['title-research', trackId]

function Sources({ sources }: { sources: Source[] }) {
  return (
    <ul className="mt-2 flex flex-col gap-2">
      {sources.map((source) => (
        <li key={source.jobId} className="text-[13px] text-body">
          <q className="break-words">{source.quote}</q>{' '}
          {source.title ? (
            <Link
              to="/jobs/$jobId"
              params={{ jobId: source.jobId }}
              className="font-semibold text-accent-soft-ink underline"
            >
              {source.title}, {source.company}
            </Link>
          ) : (
            <span className="text-faint">A job you have since removed</span>
          )}
        </li>
      ))}
    </ul>
  )
}

function Results({ research }: { research: TitleResearch }) {
  const result = research.result
  if (!result) return null
  return (
    <div className="flex flex-col gap-3">
      {research.outOfDate && (
        <p className="text-[13px] font-bold text-ink">
          Your marked jobs or your profile changed since this was made.
        </p>
      )}
      <h3 className="font-bold text-ink">What these jobs need done</h3>
      {result.problems.length === 0 && (
        <p className="text-sm text-faint">
          No clear problems were found in these postings.
        </p>
      )}
      <ul className="flex flex-col gap-2.5">
        {result.problems.map((problem) => (
          <li
            key={problem.text}
            className="rounded-xl border border-border p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-ink">{problem.text}</span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${TONE[problem.coverage]}`}
              >
                {COVERAGE[problem.coverage].label}
              </span>
            </div>
            <details className="mt-1">
              <summary className="min-h-11 cursor-pointer content-center text-[13px] font-semibold text-muted">
                {inPostings(problem.count, result.analysed)}. Show why
              </summary>
              <Sources sources={problem.sources} />
              <p className="mt-2 text-[13px] text-muted">
                {COVERAGE[problem.coverage].advice}
              </p>
              <ul className="list-disc pl-5 text-[13px] text-body">
                {problem.facts.map((fact) => (
                  <li key={fact.id} className="break-words">
                    {fact.text}
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
      {result.skills.length > 0 && (
        <>
          <h3 className="font-bold text-ink">Skills they name</h3>
          <ul className="flex flex-wrap gap-2">
            {result.skills.map((skill) => (
              <li
                key={skill.text}
                className="rounded-full border border-border-strong px-3 py-1 text-[13px] text-ink"
              >
                {skill.text}
                <span className="ml-2 text-faint">
                  {skill.count}
                  <span className="sr-only"> postings</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

/** For one track: the jobs marked "I could do this job", and what they ask for. */
export function TitleResearchPanel({ trackId }: { trackId: string }) {
  const client = useQueryClient()
  const query = useQuery({
    queryKey: researchKey(trackId),
    queryFn: async () => {
      const result = await getResearch(trackId)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
    refetchInterval: (q) => (q.state.data?.status === 'running' ? 3000 : false),
  })
  const change = useMutation({
    mutationFn: async (jobId: string | null) => {
      const result = jobId
        ? await setPick(trackId, jobId, false)
        : await startResearch(trackId)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    onSuccess: (data) => {
      client.setQueryData(researchKey(trackId), data)
      void client.invalidateQueries({ queryKey: ['usage'] })
    },
  })

  const research = query.data
  const action = research ? studyAction(research) : null
  const note = research ? caution(research) : null

  return (
    <section
      aria-labelledby="research-title"
      className="flex flex-col gap-3.5 rounded-[20px] border border-border bg-surface p-5"
    >
      <div>
        <h2
          id="research-title"
          className="font-display text-[17px] font-bold text-ink"
        >
          What these jobs ask for
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-faint">
          Open jobs you could do and mark them. We show what keeps coming up and
          what your profile covers.
        </p>
      </div>
      {query.isError ? (
        <Problem
          title="We could not load this"
          body={researchError(query.error.message)}
        >
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {query.isFetching ? 'Trying…' : 'Try again'}
          </button>
        </Problem>
      ) : !research ? (
        <div
          aria-busy="true"
          aria-label="Loading what these jobs ask for"
          className="h-16 animate-pulse rounded-xl bg-surface-sunken"
        />
      ) : (
        <>
          {research.picks.length === 0 ? (
            <p className="text-sm text-faint">
              No jobs marked yet.{' '}
              <Link
                to="/jobs"
                className="font-semibold text-accent-soft-ink underline"
              >
                Open your jobs
              </Link>
            </p>
          ) : (
            <details>
              <summary className="min-h-11 cursor-pointer content-center text-sm font-bold text-ink">
                {research.picks.length} of {research.limit} jobs marked
              </summary>
              <ul className="flex flex-col gap-1">
                {research.picks.map((pick) => (
                  <li
                    key={pick.jobId}
                    className="flex items-center justify-between gap-2 text-[13px] text-body"
                  >
                    <span className="break-words">
                      {pick.title}, {pick.company}
                    </span>
                    <button
                      type="button"
                      className={BTN_GHOST}
                      disabled={change.isPending}
                      onClick={() => change.mutate(pick.jobId)}
                    >
                      Remove
                      <span className="sr-only"> {pick.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {research.status === 'running' && (
            <p role="status" className="text-sm font-bold text-ink">
              Reading your marked jobs. This takes a few minutes, and you can
              leave this page.
            </p>
          )}
          {research.status === 'failed' && (
            <p role="alert" className="text-sm font-bold text-bad-ink">
              {researchError(research.code)}
            </p>
          )}
          {change.isError && (
            <p role="alert" className="text-sm font-bold text-bad-ink">
              {researchError(change.error.message)}
            </p>
          )}
          {note && <p className="text-[13px] text-muted">{note}</p>}
          {action && (
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                className={`${BTN_PRIMARY} self-start`}
                disabled={change.isPending}
                onClick={() => change.mutate(null)}
              >
                {change.isPending ? 'Working…' : action}
              </button>
              <LeftThisMonth workflow="research" noun="job study steps" />
            </div>
          )}
          <Results research={research} />
        </>
      )}
    </section>
  )
}
