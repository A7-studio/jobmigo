import { Link } from '@tanstack/react-router'
import { Icon } from '#/components/ui/icons'
import type { Match } from '#/lib/discovery-api'
import { fitWords, postedNote } from '#/lib/discovery-view'
import { aboutJob, jobFacts, payText, plain, topReason } from '#/lib/job-card'

const TILES = [
  'bg-accent-soft text-accent-soft-ink',
  'bg-info-bg text-info-ink',
  'bg-good-bg text-good-ink',
  'bg-warn-bg text-warn-ink',
]

/** The company's first letter. The same company always has the same colour. */
export function Tile({
  company,
  small = false,
}: {
  company: string
  small?: boolean
}) {
  const sum = [...company].reduce((n, c) => n + c.charCodeAt(0), 0)
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-2xl font-display font-bold ${small ? 'size-12 text-xl' : 'size-14 text-2xl'} ${TILES[sum % TILES.length]}`}
    >
      {(/[\p{L}\p{N}]/u.exec(company)?.[0] ?? '?').toUpperCase()}
    </span>
  )
}

const fitTone = (score: number) =>
  score >= 70
    ? 'bg-good-bg text-good-ink'
    : score >= 50
      ? 'bg-info-bg text-info-ink'
      : 'bg-neutral-bg text-neutral-ink'

/** How well it fits, and when it was posted. */
function Chips({ match }: { match: Match }) {
  const posted = postedNote(match.postedAt)
  const chip = 'rounded-full px-2.5 py-1 text-xs font-bold'
  return (
    <span className="flex flex-wrap gap-1.5">
      <span className={`${chip} ${fitTone(match.score)}`}>
        {fitWords(match.score)}
      </span>
      {posted ? (
        <span className={`${chip} bg-neutral-bg text-neutral-ink`}>
          {posted}
        </span>
      ) : null}
    </span>
  )
}

/** Company, fit, date, pay and the stated facts, above a job's one question. */
export function JobSummary({
  match,
  country,
}: {
  match: Match
  country: string
}) {
  const company = plain(match.company)
  const { industry } = aboutJob(match)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Tile company={company} />
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="break-words text-sm text-muted">
            <strong className="text-ink">{company}</strong>
            {industry ? ` · ${industry}` : ''}
          </p>
          <Chips match={match} />
        </div>
      </div>
      <Facts match={match} country={country} />
    </div>
  )
}

function Facts({ match, country }: { match: Match; country: string }) {
  return (
    <span className="flex flex-col gap-2">
      {match.salary ? (
        <span className="break-words text-base font-bold text-ink">
          {payText(match.salary)}
        </span>
      ) : null}
      <span className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-body">
        {jobFacts(match, country).map((fact) => (
          <span key={fact.icon} className="inline-flex items-center gap-1.5">
            <span className="shrink-0 text-faint">
              <Icon name={fact.icon} size={16} />
            </span>
            {fact.text}
          </span>
        ))}
      </span>
    </span>
  )
}

/** One job in the feed. The whole card is one thing to press. */
export function JobCard({
  match,
  country,
  onOpen,
}: {
  match: Match
  country: string
  onOpen: () => void
}) {
  const company = plain(match.company)
  const { industry, text } = aboutJob(match)
  const why = topReason(match)
  return (
    <Link
      to="/find"
      search={{ job: match.id }}
      onClick={onOpen}
      aria-label={`${plain(match.title)}, ${company}`}
      className="group flex h-full flex-col gap-4 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-accent-mid sm:p-5"
    >
      <span className="flex items-start gap-3.5">
        <Tile company={company} />
        <span className="flex min-w-0 flex-col gap-1.5">
          <Chips match={match} />
          <span className="break-words font-display text-xl leading-snug font-bold text-ink">
            {plain(match.title)}
          </span>
          <span className="break-words text-sm text-muted">
            <strong className="text-ink">{company}</strong>
            {industry ? ` · ${industry}` : ''}
          </span>
        </span>
      </span>
      <Facts match={match} country={country} />
      {text ? (
        <span className="line-clamp-3 text-sm leading-relaxed text-body">
          {text}
        </span>
      ) : null}
      <span className="mt-auto flex items-end justify-between gap-4 border-t border-border pt-3 text-sm">
        <span className="min-w-0 break-words text-muted">{why}</span>
        <span className="inline-flex shrink-0 items-center gap-1 font-bold text-accent-soft-ink">
          See job
          <span className="transition-transform group-hover:translate-x-0.5">
            <Icon name="arrow-right" size={16} />
          </span>
        </span>
      </span>
    </Link>
  )
}
