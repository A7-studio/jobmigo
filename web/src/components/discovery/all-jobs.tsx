import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Icon } from '#/components/ui/icons'
import { IconButton } from '#/components/ui/icon-button'
import { Problem } from '#/components/cv/parts'
import { browseJobs } from '#/lib/discovery-api'
import type { BrowseQuery } from '#/lib/discovery-api'
import {
  JOB_TYPES,
  LEVELS,
  REACHES,
  WORK_MODES,
  sourceLabel,
} from '#/lib/discovery-view'
import { MatchCard } from './match-card'
import type { Decide } from './match-card'
import { SiteLinks } from './matches-grid'

const FIELD =
  'min-h-10 rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink'
const SOURCES = [
  'myjobmag',
  'careerpoint',
  'jobgether',
  'serpapi',
  'remotive',
  'remoteok',
  'jobicy',
  'himalayas',
  'reliefweb',
  'greenhouse',
  'lever',
  'ashby',
]

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (next: string) => void
}) {
  return (
    <label className="flex flex-col text-xs font-bold text-muted">
      <span className="sr-only">{label}</span>
      <select
        className={FIELD}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{label}: any</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * Every job the search found, not only the best matches: filtered, sorted and paged by
 * the server, nearest to the person first.
 */
export function AllJobs({
  busy,
  decide,
  version,
  country = '',
}: {
  busy: boolean
  decide: Decide
  /** Changes when a decision or a search should make the list load again. */
  version: number
  country?: string
}) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState<BrowseQuery>({ sort: 'foryou', page: 1 })
  // Wait for a pause in typing before asking the server.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(text.trim())
      setQuery((c) => ({ ...c, page: 1 }))
    }, 300)
    return () => clearTimeout(t)
  }, [text])
  const asked: BrowseQuery = { ...query, q, size: 24 }
  const list = useQuery({
    queryKey: ['discovery-browse', asked, version],
    queryFn: async () => {
      const result = await browseJobs(asked)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
    placeholderData: (previous) => previous,
  })
  const change = (next: Partial<BrowseQuery>) =>
    setQuery((c) => ({ ...c, ...next, page: 1 }))
  const data = list.data

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-56 flex-1 flex-col text-xs font-bold text-muted">
          <span className="sr-only">Search all jobs</span>
          <span className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint">
              <Icon name="search" size={18} />
            </span>
            <input
              type="search"
              value={text}
              placeholder="Role, company or place"
              onChange={(e) => setText(e.target.value)}
              className={`${FIELD} w-full pl-10 font-normal`}
            />
          </span>
        </label>
        <Choice
          label="Where"
          value={query.reach === undefined ? '' : String(query.reach)}
          options={REACHES.map((r) => ({
            value: String(r.value),
            label: r.label,
          }))}
          onChange={(v) => change({ reach: v === '' ? undefined : Number(v) })}
        />
        <Choice
          label="Fit"
          value={query.fit ?? ''}
          options={[
            { value: 'strong', label: 'Strong' },
            { value: 'good', label: 'Good' },
            { value: 'possible', label: 'Possible' },
          ]}
          onChange={(v) => change({ fit: v || undefined })}
        />
        <Choice
          label="Posted"
          value={query.days ? String(query.days) : ''}
          options={[
            { value: '3', label: 'Last 3 days' },
            { value: '7', label: 'Last 7 days' },
            { value: '14', label: 'Last 14 days' },
          ]}
          onChange={(v) => change({ days: v ? Number(v) : undefined })}
        />
        <Choice
          label="From"
          value={query.source ?? ''}
          options={SOURCES.map((s) => ({ value: s, label: sourceLabel(s) }))}
          onChange={(v) => change({ source: v || undefined })}
        />
        <Choice
          label="Work style"
          value={query.workMode ?? ''}
          options={WORK_MODES}
          onChange={(v) => change({ workMode: v || undefined })}
        />
        <Choice
          label="Level"
          value={query.level ?? ''}
          options={LEVELS}
          onChange={(v) => change({ level: v || undefined })}
        />
        <Choice
          label="Job type"
          value={query.jobType ?? ''}
          options={JOB_TYPES}
          onChange={(v) => change({ jobType: v || undefined })}
        />
        <label className="flex flex-col text-xs font-bold text-muted">
          <span className="sr-only">Order</span>
          <select
            className={FIELD}
            value={query.sort ?? 'foryou'}
            onChange={(e) =>
              change({ sort: e.target.value as BrowseQuery['sort'] })
            }
          >
            <option value="foryou">For you (nearest first)</option>
            <option value="fit">Best fit</option>
            <option value="newest">Newest</option>
          </select>
        </label>
      </div>

      {list.isError ? (
        <Problem
          title="We could not load the jobs"
          body="Your jobs are safe. Try again in a moment."
        >
          <button
            type="button"
            className="min-h-10 rounded-full border border-border-strong px-4 text-sm font-bold"
            onClick={() => void list.refetch()}
          >
            Try again
          </button>
        </Problem>
      ) : null}
      {list.isPending ? (
        <div
          role="status"
          aria-label="Loading all jobs"
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
        >
          {[0, 1, 2].map((n) => (
            <div
              key={n}
              aria-hidden="true"
              className="shimmer h-44 rounded-2xl"
            />
          ))}
        </div>
      ) : null}
      {data ? (
        <>
          <p role="status" aria-live="polite" className="text-sm text-muted">
            {data.total === 0
              ? 'No jobs match. Press Search now, or try fewer filters.'
              : `${data.total} ${data.total === 1 ? 'job' : 'jobs'}, page ${data.page} of ${data.pages}`}
          </p>
          {data.items.length > 0 ? (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4">
              {data.items.map((m) => (
                <MatchCard
                  key={m.id}
                  match={m}
                  busy={busy}
                  decide={decide}
                  country={country}
                />
              ))}
            </ul>
          ) : null}
          {data.others > 0 || query.others ? (
            <button
              type="button"
              className="self-center min-h-10 rounded-full border border-border-strong px-4 text-sm font-bold"
              onClick={() =>
                setQuery((c) => ({ ...c, others: !c.others, page: 1 }))
              }
            >
              {query.others
                ? 'Hide jobs outside your roles'
                : `Show ${data.others} other ${data.others === 1 ? 'job' : 'jobs'} near you, outside your roles`}
            </button>
          ) : null}
          <SiteLinks words={q} />
          {data.pages > 1 ? (
            <nav
              aria-label="Pages of jobs"
              className="flex items-center justify-center gap-1"
            >
              <IconButton
                small
                tone="ghost"
                icon="chevron-left"
                label="Previous page"
                disabled={data.page === 1}
                onClick={() => setQuery((c) => ({ ...c, page: data.page - 1 }))}
              />
              <span className="text-[13px] text-muted">
                Page {data.page} of {data.pages}
              </span>
              <IconButton
                small
                tone="ghost"
                icon="chevron-right"
                label="Next page"
                disabled={data.page === data.pages}
                onClick={() => setQuery((c) => ({ ...c, page: data.page + 1 }))}
              />
            </nav>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
