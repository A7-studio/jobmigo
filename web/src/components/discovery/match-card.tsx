import { Link } from '@tanstack/react-router'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import type { Match } from '#/lib/discovery-api'
import { fitWords, postedNote, sourceLabel } from '#/lib/discovery-view'
import { safeHref } from '#/lib/jobs-view'

export type Decide = (
  match: Match,
  state: 'new' | 'kept' | 'skipped',
) => Promise<void>

/** One job the search found: why it fits, and the choice to keep or skip it. */
export function MatchCard({
  match,
  busy,
  decide,
}: {
  match: Match
  busy: boolean
  decide: Decide
}) {
  const href = safeHref(match.url)
  const posted = postedNote(match.postedAt)
  const kept = match.state === 'kept'
  const meta = [
    match.location,
    sourceLabel(match.source),
    posted,
    match.salary,
  ].filter((v): v is string => Boolean(v))

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-[17px] font-bold text-ink">
            {match.title}
          </h3>
          <p className="text-sm text-muted">{match.company}</p>
        </div>
        {match.state !== 'filtered' && (
          <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-bold text-accent-soft-ink">
            {fitWords(match.score)}
          </span>
        )}
      </div>
      <p className="text-[13px] text-faint">{meta.join(' · ')}</p>
      {match.filterReason !== null && (
        <p className="rounded-xl bg-neutral-bg px-3 py-2 text-[13px] text-neutral-ink">
          Filtered out: {match.filterReason}
        </p>
      )}
      {match.reasons.length > 0 && (
        <ul className="flex flex-col gap-1 text-[13px] text-muted">
          {match.reasons.map((reason) => (
            <li key={reason}>• {reason}</li>
          ))}
        </ul>
      )}
      <p className="line-clamp-3 text-[13px] leading-relaxed text-muted">
        {match.snippet}
      </p>
      <div className="flex flex-wrap items-center gap-2.5">
        {kept ? (
          match.jobId !== null && (
            <Link
              to="/jobs/$jobId"
              params={{ jobId: match.jobId }}
              className={BTN_PRIMARY}
            >
              See your application
            </Link>
          )
        ) : match.state === 'skipped' ? (
          <button
            type="button"
            className={BTN}
            disabled={busy}
            onClick={() => void decide(match, 'new')}
          >
            Put back
            <span className="sr-only"> {match.title}</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              className={BTN_PRIMARY}
              disabled={busy}
              onClick={() => void decide(match, 'kept')}
            >
              I’m interested
              <span className="sr-only"> in {match.title}</span>
            </button>
            <button
              type="button"
              className={BTN}
              disabled={busy}
              onClick={() => void decide(match, 'skipped')}
            >
              Not for me
              <span className="sr-only">: {match.title}</span>
            </button>
          </>
        )}
        {href !== null && (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[13px] font-semibold text-accent-soft-ink underline"
          >
            Read the posting on {sourceLabel(match.source)}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </div>
    </li>
  )
}
