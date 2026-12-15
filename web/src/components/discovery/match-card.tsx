import { Link } from '@tanstack/react-router'
import { Icon } from '#/components/ui/icons'
import {
  IconButton,
  IconLink,
  iconButtonClass,
} from '#/components/ui/icon-button'
import type { Match } from '#/lib/discovery-api'
import {
  cardReasons,
  factLabels,
  fitBand,
  fitWords,
  postedNote,
  reachLabel,
  sourceLabel,
  strength,
} from '#/lib/discovery-view'
import { safeHref } from '#/lib/jobs-view'

const FIT_TONE = {
  strong: 'bg-good-bg text-good-ink',
  good: 'bg-info-bg text-info-ink',
  possible: 'bg-neutral-bg text-neutral-ink',
} as const

export type Decide = (
  match: Match,
  state: 'new' | 'kept' | 'skipped',
) => Promise<void>

/** One job the search found: why it fits, and the choice to keep or skip it. */
export function MatchCard({
  match,
  busy,
  decide,
  first = false,
  country = '',
}: {
  match: Match
  busy: boolean
  decide: Decide
  /** The first card in a list writes its actions out, so the icons are learned once. */
  first?: boolean
  /** The country the search is for, so "near" reads as "In Kenya". */
  country?: string
}) {
  const href = safeHref(match.url)
  const posted = postedNote(match.postedAt)
  const kept = match.state === 'kept'
  // The place is said once: by the ring label when it is clear, else in its own words.
  const meta = [
    reachLabel(match.reach, country) === null ? match.location : null,
    posted,
    match.salary,
  ].filter((v): v is string => Boolean(v))
  const facts = factLabels(match, country)
  const reasons = cardReasons(match)

  return (
    <li className="flex h-full flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-[17px] font-bold text-ink">
            {match.title}
          </h3>
          <p className="text-sm text-muted">{match.company}</p>
        </div>
        {match.state !== 'filtered' && (
          <span
            title={`How closely this job matches your roles and what you want: ${strength(match.score)} of 100`}
            className={`rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap ${FIT_TONE[fitBand(match.score)]}`}
          >
            {fitWords(match.score)}
          </span>
        )}
      </div>
      {meta.length > 0 && (
        <p className="text-[13px] text-faint">{meta.join(' · ')}</p>
      )}
      {facts.length > 0 && (
        <ul
          aria-label="Read from the posting"
          className="flex flex-wrap gap-1.5"
        >
          {facts.map((fact) => (
            <li
              key={fact}
              className="rounded-full bg-surface-sunken px-2.5 py-0.5 text-xs font-semibold text-muted"
            >
              {fact}
            </li>
          ))}
        </ul>
      )}
      {match.filterReason !== null && (
        <p className="rounded-xl bg-neutral-bg px-3 py-2 text-[13px] text-neutral-ink">
          Filtered out: {match.filterReason}
        </p>
      )}
      {reasons.length > 0 && (
        <ul className="flex flex-col gap-1 text-[13px] text-muted">
          {reasons.map((reason) => (
            <li key={reason}>• {reason}</li>
          ))}
        </ul>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {kept ? (
          match.jobId !== null && (
            <Link
              to="/jobs/$jobId"
              params={{ jobId: match.jobId }}
              className={iconButtonClass('primary', true, true)}
            >
              <Icon name="arrow-right" size={16} />
              <span>See your application</span>
            </Link>
          )
        ) : match.state === 'skipped' ? (
          <IconButton
            icon="undo"
            label={`Put back ${match.title}`}
            tip="Put back"
            small
            showLabel={first}
            disabled={busy}
            onClick={() => void decide(match, 'new')}
          />
        ) : (
          <>
            <IconButton
              icon="check"
              tone="primary"
              label={`I’m interested in ${match.title}`}
              tip="I’m interested"
              small
              showLabel={first}
              disabled={busy}
              onClick={() => void decide(match, 'kept')}
            />
            <IconButton
              icon="x"
              label={`Not for me: ${match.title}`}
              tip="Not for me"
              small
              showLabel={first}
              disabled={busy}
              onClick={() => void decide(match, 'skipped')}
            />
          </>
        )}
        {href !== null && (
          <IconLink
            icon="external"
            label={`Read the posting for ${match.title} on ${sourceLabel(match.source)}`}
            tip="Read the posting"
            href={href}
            small
            showLabel={first}
          />
        )}
      </div>
    </li>
  )
}
