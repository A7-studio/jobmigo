import type { Ref } from 'react'
import type { Match } from '#/lib/discovery-api'
import { cardReasons } from '#/lib/discovery-view'
import { aboutJob, plain } from '#/lib/job-card'
import { safeHref } from '#/lib/jobs-view'
import { Ask, YesNo } from './ask'
import { JobSummary } from './job-card'

/** One job that was found, and the only question about it. On Today and Find jobs. */
export function MatchAsk({
  match,
  country,
  busy,
  heading,
  onYes,
  onNo,
}: {
  match: Match
  country: string
  busy: boolean
  heading: Ref<HTMLHeadingElement>
  onYes: () => void
  /** Null for a job already hidden: there is nothing left to say no to. */
  onNo: (() => void) | null
}) {
  const href = safeHref(match.url)
  const reasons = cardReasons(match, 3)
  const { text } = aboutJob(match)
  return (
    <Ask question={plain(match.title)} heading={heading}>
      <JobSummary match={match} country={country} />
      {match.filterReason ? (
        <p className="text-ink">We hid this one: {match.filterReason}</p>
      ) : null}
      {reasons.length > 0 ? (
        <div className="rounded-2xl bg-accent-wash p-4 text-ink">
          <h3 className="font-bold">Why we picked it for you</h3>
          <ul className="mt-1 list-disc pl-5">
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="font-bold text-ink">Want this job?</p>
      <YesNo busy={busy} onYes={onYes} onNo={onNo} />
      {text ? (
        <div>
          <h3 className="font-bold text-ink">From the posting</h3>
          <p className="mt-1 break-words leading-relaxed text-body">{text}</p>
        </div>
      ) : null}
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center self-start text-sm font-bold text-accent-soft-ink underline"
        >
          Read the whole posting
        </a>
      ) : null}
    </Ask>
  )
}
