import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Icon } from '#/components/ui/icons'
import {
  IconButton,
  IconLink,
  iconButtonClass,
} from '#/components/ui/icon-button'
import type { Match } from '#/lib/discovery-api'
import {
  allFacts,
  cardReasons,
  factLabels,
  fitBand,
  fitWords,
  initial,
  listKey,
  nextSelection,
  placeText,
  postedNote,
  reachLabel,
  ringGroups,
  sourceLabel,
  strength,
} from '#/lib/discovery-view'
import type { RingGroup } from '#/lib/discovery-view'
import { safeHref } from '#/lib/jobs-view'
import type { Decide } from './match-card'

const RING_TONE = {
  strong: 'text-good-ink',
  good: 'text-info-ink',
  possible: 'text-faint',
} as const

const PILL_TONE = {
  strong: 'bg-good-bg text-good-ink',
  good: 'bg-info-bg text-info-ink',
  possible: 'bg-neutral-bg text-neutral-ink',
} as const

/** The match score as a small ring with the number inside. */
export function ScoreRing({ score }: { score: number }) {
  const value = strength(score)
  const r = 17
  const length = 2 * Math.PI * r
  return (
    <span
      className={`relative inline-flex size-11 shrink-0 items-center justify-center ${RING_TONE[fitBand(score)]}`}
      title={`${fitWords(score)}: ${value}%`}
    >
      <svg viewBox="0 0 40 40" className="absolute inset-0" aria-hidden="true">
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.18"
          strokeWidth="3"
        />
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${(value / 100) * length} ${length}`}
          transform="rotate(-90 20 20)"
        />
      </svg>
      <span className="text-[13px] font-bold">{value}</span>
      <span className="sr-only">
        {fitWords(score)}, {value} percent
      </span>
    </span>
  )
}

function CompanyMark({ company }: { company: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-sunken font-display text-base font-bold text-muted"
    >
      {initial(company)}
    </span>
  )
}

/** Keep, skip or put back, and the posting's own page. */
function Actions({
  match,
  busy,
  decide,
  showLabel = false,
}: {
  match: Match
  busy: boolean
  decide: Decide
  showLabel?: boolean
}) {
  const href = safeHref(match.url)
  if (match.state === 'kept') {
    return match.jobId === null ? null : (
      <Link
        to="/jobs/$jobId"
        params={{ jobId: match.jobId }}
        className={iconButtonClass('primary', true, true)}
      >
        <Icon name="arrow-right" size={16} />
        <span>See your application</span>
      </Link>
    )
  }
  return (
    <>
      {match.state === 'skipped' ? (
        <IconButton
          icon="undo"
          label={`Put back ${match.title}`}
          tip="Put back"
          small
          showLabel={showLabel}
          disabled={busy}
          onClick={() => void decide(match, 'new')}
        />
      ) : (
        <>
          <IconButton
            icon="check"
            tone="primary"
            label={`I’m interested in ${match.title}`}
            tip="I’m interested (y)"
            small
            showLabel={showLabel}
            disabled={busy}
            onClick={() => void decide(match, 'kept')}
          />
          <IconButton
            icon="x"
            label={`Not for me: ${match.title}`}
            tip="Not for me (n)"
            small
            showLabel={showLabel}
            disabled={busy}
            onClick={() => void decide(match, 'skipped')}
          />
        </>
      )}
      {href !== null && (
        <IconLink
          icon="external"
          label={`Read the posting for ${match.title} on ${sourceLabel(match.source)}`}
          tip="Read the posting (o)"
          href={href}
          small
          showLabel={showLabel}
        />
      )}
    </>
  )
}

/** One job in the list: who, where, why, and how well it fits. */
export function MatchRow({
  match,
  selected,
  busy,
  decide,
  onSelect,
  country = '',
}: {
  match: Match
  selected: boolean
  busy: boolean
  decide: Decide
  onSelect: () => void
  country?: string
}) {
  const posted = postedNote(match.postedAt)
  const reasons = cardReasons(match)
  const warn = match.facts.level === 'entry'
  return (
    <li
      data-match={match.id}
      className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition ${
        selected
          ? 'border-ink bg-surface shadow-sm'
          : 'border-border bg-surface hover:border-border-strong'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <CompanyMark company={match.company} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-display text-[15px] font-bold text-ink">
            {match.title}
          </span>
          <span className="truncate text-[13px] text-muted">
            {[match.company, placeText(match, country), posted]
              .filter(Boolean)
              .join(' · ')}
            {warn && (
              <span className="ml-2 rounded-full bg-warn-bg px-2 py-0.5 text-[11px] font-bold text-warn-ink">
                Entry level
              </span>
            )}
          </span>
          {reasons.length > 0 && (
            <span className="truncate text-[12px] text-faint">
              {reasons.join(' · ')}
            </span>
          )}
        </span>
      </button>
      {match.state !== 'filtered' && <ScoreRing score={match.score} />}
      <span className="hidden items-center gap-1.5 sm:flex">
        <Actions match={match} busy={busy} decide={decide} />
      </span>
    </li>
  )
}

/** The selected job in full, beside the list (or as its own view on a phone). */
export function MatchDetail({
  match,
  busy,
  decide,
  country = '',
  onBack,
}: {
  match: Match
  busy: boolean
  decide: Decide
  country?: string
  onBack?: () => void
}) {
  const posted = postedNote(match.postedAt)
  const place = reachLabel(match.reach, country)
  const facts = [
    ...new Set([...factLabels(match, country), ...allFacts(match)]),
  ]
  return (
    <article
      aria-label={`${match.title} at ${match.company}`}
      className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5"
    >
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 self-start text-sm font-bold text-accent-soft-ink lg:hidden"
        >
          <Icon name="chevron-left" size={16} /> Back to the list
        </button>
      )}
      <header className="flex items-start gap-3">
        <CompanyMark company={match.company} />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-xl font-bold text-ink">
            {match.title}
          </h3>
          <p className="text-sm text-muted">{match.company}</p>
        </div>
        {match.state !== 'filtered' && <ScoreRing score={match.score} />}
      </header>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-faint">Where</dt>
        <dd className="text-ink">
          {place ?? 'Place not stated'}
          {match.location && match.location !== place && (
            <span className="text-muted"> ({match.location})</span>
          )}
        </dd>
        {posted && (
          <>
            <dt className="text-faint">Posted</dt>
            <dd className="text-ink">{posted}</dd>
          </>
        )}
        {match.salary && (
          <>
            <dt className="text-faint">Pay</dt>
            <dd className="text-ink">{match.salary}</dd>
          </>
        )}
        <dt className="text-faint">Found on</dt>
        <dd className="text-ink">{sourceLabel(match.source)}</dd>
      </dl>

      {facts.length > 0 && (
        <ul
          aria-label="Read from the posting"
          className="flex flex-wrap gap-1.5"
        >
          {facts.map((f) => (
            <li
              key={f}
              className="rounded-full bg-surface-sunken px-2.5 py-0.5 text-xs font-semibold text-muted"
            >
              {f}
            </li>
          ))}
        </ul>
      )}

      {match.filterReason !== null && (
        <p className="rounded-xl bg-neutral-bg px-3 py-2 text-[13px] text-neutral-ink">
          Filtered out: {match.filterReason}
        </p>
      )}

      {match.reasons.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
            Why it fits
            {match.state !== 'filtered' && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${PILL_TONE[fitBand(match.score)]}`}
              >
                {fitWords(match.score)}
              </span>
            )}
          </h4>
          <ul className="flex flex-col gap-1 text-[13px] text-muted">
            {match.reasons.map((r) => (
              <li key={r}>• {r}</li>
            ))}
          </ul>
        </section>
      )}

      {match.snippet && (
        <section className="flex flex-col gap-1.5">
          <h4 className="text-sm font-bold text-ink">From the posting</h4>
          <p className="max-h-60 overflow-y-auto text-[13px] leading-relaxed whitespace-pre-line text-muted">
            {match.snippet}
          </p>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <Actions match={match} busy={busy} decide={decide} showLabel />
      </div>
    </article>
  )
}

const KEYS: [string, string][] = [
  ['j / ↓', 'Next job'],
  ['k / ↑', 'Previous job'],
  ['y', 'I’m interested'],
  ['n', 'Not for me'],
  ['o', 'Read the posting'],
  ['?', 'Show or hide these keys'],
]

/**
 * The jobs to decide on as a compact list, with the selected one open beside it. In
 * rings (nearest first) when `grouped`. Keys move and decide without a mouse.
 */
export function MatchList({
  matches,
  busy,
  decide,
  grouped,
  country = '',
}: {
  matches: readonly Match[]
  busy: boolean
  decide: Decide
  grouped: boolean
  country?: string
}) {
  const groups: RingGroup[] = useMemo(
    () =>
      grouped
        ? ringGroups(matches, country)
        : [{ key: 'all', label: null, items: [...matches] }],
    [matches, grouped, country],
  )
  const ordered = useMemo(() => groups.flatMap((g) => g.items), [groups])
  const ids = useMemo(() => ordered.map((m) => m.id), [ordered])
  const [selectedId, setSelectedId] = useState<string | null>(ids[0] ?? null)
  const [opened, setOpened] = useState(false)
  const [help, setHelp] = useState(false)
  const lastIds = useRef<readonly string[]>(ids)
  const listRef = useRef<HTMLDivElement>(null)

  // When the selected job leaves (decided), select the one that took its place.
  useEffect(() => {
    if (selectedId === null || !ids.includes(selectedId)) {
      const next =
        selectedId === null
          ? (ids[0] ?? null)
          : nextSelection(lastIds.current, selectedId)
      setSelectedId(
        next !== null && ids.includes(next) ? next : (ids[0] ?? null),
      )
    }
    lastIds.current = ids
  }, [ids, selectedId])

  const selected = ordered.find((m) => m.id === selectedId) ?? null

  const decideHere: Decide = async (match, state) => {
    if (state !== 'new' && match.id === selectedId) {
      setSelectedId(nextSelection(ids, match.id))
    }
    await decide(match, state)
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const key = listKey(e)
      if (key === null) return
      if (key === 'help') {
        setHelp((v) => !v)
        return
      }
      const at = selectedId === null ? -1 : ids.indexOf(selectedId)
      const current = at >= 0 ? ordered[at] : null
      if (key === 'down' || key === 'up') {
        const next =
          key === 'down'
            ? Math.min(at + 1, ids.length - 1)
            : Math.max(at - 1, 0)
        if (ids[next]) {
          e.preventDefault()
          setSelectedId(ids[next])
          listRef.current
            ?.querySelector(`[data-match="${ids[next]}"]`)
            ?.scrollIntoView({ block: 'nearest' })
        }
        return
      }
      if (!current || busy) return
      if (key === 'keep' && current.state === 'new') {
        void decideHere(current, 'kept')
      } else if (key === 'skip' && current.state === 'new') {
        void decideHere(current, 'skipped')
      } else if (key === 'open') {
        const href = safeHref(current.url)
        if (href) window.open(href, '_blank', 'noopener,noreferrer')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div
        ref={listRef}
        role="region"
        aria-label="Jobs to decide on"
        className={`flex flex-col gap-4 ${opened ? 'hidden lg:flex' : ''}`}
      >
        {groups.map((group) => (
          <section
            key={group.key}
            aria-label={group.label ?? 'Jobs'}
            className="flex flex-col gap-2"
          >
            {group.label && (
              <h3 className="font-display text-sm font-bold text-muted">
                {group.label}{' '}
                <span className="font-normal">({group.items.length})</span>
              </h3>
            )}
            <ul className="flex flex-col gap-2">
              {group.items.map((m) => (
                <MatchRow
                  key={m.id}
                  match={m}
                  selected={m.id === selectedId}
                  busy={busy}
                  decide={decideHere}
                  country={country}
                  onSelect={() => {
                    setSelectedId(m.id)
                    setOpened(true)
                  }}
                />
              ))}
            </ul>
          </section>
        ))}
        <p className="hidden text-[12px] text-faint lg:block">
          Tip: press{' '}
          <button
            type="button"
            onClick={() => setHelp((v) => !v)}
            className="font-bold underline"
          >
            ?
          </button>{' '}
          for keys to move and decide without a mouse.
        </p>
        {help && (
          <dl
            aria-label="Keys"
            className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-xl bg-surface-sunken p-3 text-[13px]"
          >
            {KEYS.map(([k, what]) => (
              <div key={k} className="contents">
                <dt className="font-mono font-bold text-ink">{k}</dt>
                <dd className="text-muted">{what}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <aside
        aria-label="The selected job"
        className={`lg:sticky lg:top-4 lg:self-start ${opened ? '' : 'hidden lg:block'}`}
      >
        {selected ? (
          <MatchDetail
            match={selected}
            busy={busy}
            decide={decideHere}
            country={country}
            onBack={() => setOpened(false)}
          />
        ) : null}
      </aside>
    </div>
  )
}
