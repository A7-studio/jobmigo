import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Icon } from '#/components/ui/icons'
import type { IconName } from '#/components/ui/icons'
import {
  IconButton,
  IconLink,
  iconButtonClass,
} from '#/components/ui/icon-button'
import type { Match } from '#/lib/discovery-api'
import {
  JOB_TYPES,
  LEVELS,
  WORK_MODES,
  allFacts,
  cardReasons,
  factLabels,
  fitBand,
  fitWord,
  fitWords,
  initial,
  listKey,
  nextSelection,
  placeText,
  postedNote,
  reachLabel,
  ringGroups,
  sourceLabel,
  scoreParts,
  strength,
} from '#/lib/discovery-view'
import type { RingGroup } from '#/lib/discovery-view'
import { safeHref } from '#/lib/jobs-view'
import type { Decide } from './match-card'

const label = (list: { value: string; label: string }[], v: string): string =>
  list.find((o) => o.value === v)?.label ?? v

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
/** The fit as a ring filled to the score, with the band's word: never a percentage. */
export function ScoreRing({
  score,
  size = 'md',
}: {
  score: number
  size?: 'md' | 'lg'
}) {
  const value = strength(score)
  const r = 17
  const length = 2 * Math.PI * r
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center ${size === 'lg' ? 'size-16' : 'size-12'} ${RING_TONE[fitBand(score)]}`}
      title={`${fitWords(score)}: ${value} of 100`}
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
      <span
        aria-hidden="true"
        className={
          size === 'lg'
            ? 'text-[11px] font-bold tracking-tight'
            : 'text-[9px] font-bold tracking-tight'
        }
      >
        {fitWord(score)}
      </span>
      <span className="sr-only">
        {fitWords(score)}, {value} of 100
      </span>
    </span>
  )
}

/** What the score is made of, part by part, so the person can check it. */
export function ScoreParts({ match }: { match: Match }) {
  const parts = scoreParts(match)
  if (parts.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-sm font-bold text-ink">
        How the score is made{' '}
        <span className="font-normal text-muted">
          ({strength(match.score)} of 100)
        </span>
      </h4>
      <ul className="flex flex-col gap-1.5">
        {parts.map((p) => (
          <li
            key={p.key}
            className="grid grid-cols-[7.5rem_1fr_3.5rem] items-center gap-3 text-[13px]"
          >
            <span className="text-muted">{p.label}</span>
            <span
              aria-hidden="true"
              className="h-1.5 overflow-hidden rounded-full bg-surface-sunken"
            >
              <span
                className="block h-full rounded-full bg-ink/60"
                style={{ width: `${(p.value / p.max) * 100}%` }}
              />
            </span>
            <span className="text-right text-ink tabular-nums">
              {p.value} of {p.max}
            </span>
          </li>
        ))}
      </ul>
    </section>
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
  const reason = cardReasons(match, 1)[0]
  const facts: { icon: IconName; text: string; warn?: boolean }[] = [
    { icon: 'pin', text: placeText(match, country) },
    ...(match.facts.workMode
      ? [
          {
            icon: 'layers' as IconName,
            text: label(WORK_MODES, match.facts.workMode),
          },
        ]
      : []),
    ...(match.facts.jobType
      ? [
          {
            icon: 'briefcase' as IconName,
            text: label(JOB_TYPES, match.facts.jobType),
          },
        ]
      : []),
    ...(match.facts.level
      ? [
          {
            icon: 'trophy' as IconName,
            text: label(LEVELS, match.facts.level),
            warn: match.facts.level === 'entry',
          },
        ]
      : []),
    ...(posted ? [{ icon: 'clock' as IconName, text: posted }] : []),
  ]
  return (
    <li
      data-match={match.id}
      className={`flex flex-col gap-3 rounded-2xl border bg-surface p-4 transition sm:flex-row sm:items-center sm:gap-5 ${
        selected
          ? 'border-ink shadow-sm'
          : 'border-border hover:border-border-strong hover:shadow-sm'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        aria-label={`Open ${match.title} at ${match.company}`}
        className="flex min-w-0 flex-1 items-start gap-4 text-left"
      >
        <CompanyMark company={match.company} />
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="font-display text-[17px] leading-snug font-bold text-ink">
            {match.title}
          </span>
          <span className="text-sm text-muted">
            {match.company}
            {match.salary ? ` · ${match.salary}` : ''}
          </span>
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            {facts.map((f) => (
              <span
                key={f.text}
                className={`inline-flex items-center gap-1.5 ${f.warn ? 'font-bold text-warn-ink' : ''}`}
              >
                <Icon name={f.icon} size={15} />
                {f.text}
              </span>
            ))}
          </span>
          {reason && <span className="text-[13px] text-faint">✓ {reason}</span>}
        </span>
      </button>
      <div className="flex items-center justify-between gap-4 border-t border-border pt-3 sm:border-0 sm:pt-0">
        {match.state !== 'filtered' && (
          <ScoreRing score={match.score} size="lg" />
        )}
        <span className="flex items-center gap-1.5">
          <Actions match={match} busy={busy} decide={decide} />
        </span>
      </div>
    </li>
  )
}

/** The selected job in full, in the drawer. */
export function MatchDetail({
  match,
  busy,
  decide,
  country = '',
  onClose,
}: {
  match: Match
  busy: boolean
  decide: Decide
  country?: string
  onClose?: () => void
}) {
  const posted = postedNote(match.postedAt)
  const place = reachLabel(match.reach, country)
  const facts = [
    ...new Set([...factLabels(match, country), ...allFacts(match)]),
  ]
  return (
    <article
      aria-label={`${match.title} at ${match.company}`}
      className="flex flex-col gap-4 p-5"
    >
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 self-start text-sm font-bold text-accent-soft-ink"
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
        {match.state !== 'filtered' && (
          <ScoreRing score={match.score} size="lg" />
        )}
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

      {match.state !== 'filtered' && <ScoreParts match={match} />}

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

/** Row-shaped placeholders with a shimmer, while the list loads. */
export function MatchRowsLoading({ rows = 4 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading jobs for you"
      className="flex flex-col gap-2.5"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:gap-5"
        >
          <div className="flex flex-1 items-start gap-4">
            <span className="shimmer size-10 shrink-0 rounded-xl" />
            <span className="flex flex-1 flex-col gap-2">
              <span className="shimmer h-4 w-3/5 rounded-md" />
              <span className="shimmer h-3 w-2/5 rounded-md" />
              <span className="flex gap-3">
                <span className="shimmer h-3 w-20 rounded-md" />
                <span className="shimmer h-3 w-16 rounded-md" />
                <span className="shimmer h-3 w-24 rounded-md" />
              </span>
            </span>
          </div>
          <div className="flex items-center gap-4">
            <span className="shimmer size-14 rounded-full" />
            <span className="flex gap-1.5">
              <span className="shimmer size-9 rounded-full" />
              <span className="shimmer size-9 rounded-full" />
              <span className="shimmer size-9 rounded-full" />
            </span>
          </div>
        </div>
      ))}
      <span className="sr-only">Loading jobs for you</span>
    </div>
  )
}

const KEYS: [string, string][] = [
  ['j / ↓', 'Next job'],
  ['k / ↑', 'Previous job'],
  ['y', 'I’m interested'],
  ['n', 'Not for me'],
  ['Enter', 'Open the job'],
  ['Esc', 'Close the job'],
  ['o', 'Read the posting'],
  ['?', 'Show or hide these keys'],
]

/**
 * The jobs to decide on as full-width rows; a row opens the job in a drawer from the
 * right (the whole screen on a phone). In rings (nearest first) when `grouped`. Keys
 * move, open and decide without a mouse.
 */
export function MatchList({
  matches,
  busy,
  decide,
  grouped,
  country = '',
  height,
  footer,
}: {
  matches: readonly Match[]
  busy: boolean
  decide: Decide
  grouped: boolean
  country?: string
  /** On wider screens the rows scroll inside this height, under the fixed filters. */
  height?: string
  /** Shown at the end of the scrolling rows, such as "Show more". */
  footer?: ReactNode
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
  const drawerRef = useRef<HTMLElement>(null)

  // The drawer takes focus when it opens, so keys and screen readers start there.
  useEffect(() => {
    if (opened) drawerRef.current?.focus()
  }, [opened])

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
  const open = opened && selected !== null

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
      if (key === 'close') {
        setOpened(false)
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
      if (!current) return
      if (key === 'detail') {
        setOpened(true)
        return
      }
      if (busy) return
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
    <div className="flex flex-col gap-4">
      <div
        ref={listRef}
        role="region"
        aria-label="Jobs to decide on"
        tabIndex={-1}
        style={height ? ({ '--list-h': height } as CSSProperties) : undefined}
        className={`flex flex-col gap-5 outline-none ${
          height
            ? 'md:max-h-[var(--list-h)] md:overflow-y-auto md:overscroll-contain md:pr-1'
            : ''
        }`}
      >
        {groups.map((group) => (
          <section
            key={group.key}
            aria-label={group.label ?? 'Jobs'}
            className="flex flex-col gap-2.5"
          >
            {group.label && (
              <h3 className="font-display text-sm font-bold text-muted">
                {group.label}{' '}
                <span className="font-normal">({group.items.length})</span>
              </h3>
            )}
            <ul className="flex flex-col gap-2.5">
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
        {footer}
      </div>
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
          className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 self-start rounded-xl bg-surface-sunken p-3 text-[13px]"
        >
          {KEYS.map(([k, what]) => (
            <div key={k} className="contents">
              <dt className="font-mono font-bold text-ink">{k}</dt>
              <dd className="text-muted">{what}</dd>
            </div>
          ))}
        </dl>
      )}

      {open && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setOpened(false)}
            className="fixed inset-0 z-40 bg-ink/30"
          />
          <aside
            ref={drawerRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={`${selected.title} at ${selected.company}`}
            className="fixed inset-y-0 right-0 z-50 w-full overflow-y-auto bg-surface shadow-2xl outline-none sm:max-w-xl sm:border-l sm:border-border"
          >
            <MatchDetail
              match={selected}
              busy={busy}
              decide={decideHere}
              country={country}
              onClose={() => setOpened(false)}
            />
          </aside>
        </>
      )}
    </div>
  )
}
