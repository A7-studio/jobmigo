import type { Ref } from 'react'
import type { Match } from '#/lib/discovery-api'
import {
  cardReasons,
  factLabels,
  placeText,
  postedNote,
} from '#/lib/discovery-view'
import { safeHref } from '#/lib/jobs-view'
import { Ask, YesNo } from './ask'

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
  const reasons = cardReasons(match)
  return (
    <Ask
      about={[
        match.company,
        placeText(match, country),
        ...factLabels(match),
        postedNote(match.postedAt),
      ]
        .filter(Boolean)
        .join(' · ')}
      question={match.title}
      heading={heading}
    >
      {match.filterReason ? (
        <p className="text-ink">We hid this one: {match.filterReason}</p>
      ) : null}
      {reasons.length > 0 || match.salary ? (
        <ul className="list-disc pl-5 text-ink">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
          {match.salary ? <li>Pay: {match.salary}</li> : null}
        </ul>
      ) : null}
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="self-start text-sm font-bold text-accent-soft-ink underline"
        >
          Read the posting
        </a>
      ) : null}
      <p className="font-bold text-ink">Want this job?</p>
      <YesNo busy={busy} onYes={onYes} onNo={onNo} />
    </Ask>
  )
}
