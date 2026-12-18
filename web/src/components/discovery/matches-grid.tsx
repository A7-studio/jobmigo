import { useEffect, useRef, useState } from 'react'
import { IconButton } from '#/components/ui/icon-button'
import type { Match } from '#/lib/discovery-api'
import { paginate, siteSearches } from '#/lib/discovery-view'
import { MatchCard } from './match-card'
import type { Decide } from './match-card'
import { MatchList } from './match-list'

/** A list grows by this many rows at a time. */
const LIST_STEP = 40

/** Other sites' own searches, opened in the person's browser; nothing is read from them. */
export function SiteLinks({ words }: { words: string }) {
  return (
    <p className="text-[13px] text-faint">
      Search on their own sites:{' '}
      {siteSearches(words).map((s, i) => (
        <span key={s.label}>
          {i > 0 ? ' · ' : ''}
          <a
            href={s.href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-accent-soft-ink underline"
          >
            {s.label}
          </a>
        </span>
      ))}
    </p>
  )
}

/** Previous and next page, with where you are. */
export function Pager({
  page,
  pages,
  onPage,
}: {
  page: number
  pages: number
  onPage: (next: number) => void
}) {
  if (pages <= 1) return null
  return (
    <nav
      aria-label="Pages of jobs"
      className="flex items-center justify-center gap-1"
    >
      <IconButton
        small
        tone="ghost"
        icon="chevron-left"
        label="Previous page"
        disabled={page === 1}
        onClick={() => onPage(page - 1)}
      />
      <span className="text-[13px] text-muted">
        Page {page} of {pages}
      </span>
      <IconButton
        small
        tone="ghost"
        icon="chevron-right"
        label="Next page"
        disabled={page === pages}
        onClick={() => onPage(page + 1)}
      />
    </nav>
  )
}

/**
 * Jobs already searched, filtered and ordered by the page above: as full-width rows
 * that open in a drawer (`list`), or as a grid of cards in pages.
 */
export function MatchesGrid({
  matches,
  busy,
  decide,
  country = '',
  layout = 'grid',
  grouped = false,
  resetKey = '',
}: {
  matches: readonly Match[]
  busy: boolean
  decide: Decide
  country?: string
  layout?: 'grid' | 'list'
  /** Rows under headings by place (only for the plain "For you" order). */
  grouped?: boolean
  /** Changes when the search or filters change, to start again at the top. */
  resetKey?: string
}) {
  const [page, setPage] = useState(1)
  const [shown, setShown] = useState(LIST_STEP)
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setPage(1)
    setShown(LIST_STEP)
  }, [resetKey])
  const view = paginate(matches, page)

  // A new page starts at the top of the grid (not on first load).
  const firstPage = useRef(true)
  useEffect(() => {
    if (firstPage.current) {
      firstPage.current = false
      return
    }
    scroller.current?.scrollIntoView({ block: 'start' })
  }, [view.page])

  if (layout === 'list') {
    return (
      <MatchList
        matches={matches.slice(0, shown)}
        busy={busy}
        decide={decide}
        grouped={grouped}
        country={country}
        footer={
          matches.length > shown ? (
            <button
              type="button"
              onClick={() => setShown((n) => n + LIST_STEP)}
              className="self-center rounded-full border border-border-strong px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
            >
              Show {Math.min(LIST_STEP, matches.length - shown)} more
            </button>
          ) : null
        }
      />
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        ref={scroller}
        role="region"
        aria-label="Jobs"
        className="scroll-mt-40"
      >
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4">
          {view.items.map((m, i) => (
            <MatchCard
              key={m.id}
              match={m}
              busy={busy}
              decide={decide}
              first={view.page === 1 && i === 0}
              country={country}
            />
          ))}
        </ul>
      </div>
      <Pager page={view.page} pages={view.pages} onPage={setPage} />
    </div>
  )
}
