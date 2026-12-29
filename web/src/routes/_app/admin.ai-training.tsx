import { useEffect, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EntryCard } from '#/components/ai-training/EntryCard'
import { EntryForm } from '#/components/ai-training/EntryForm'
import { BTN, BTN_PRIMARY, Problem } from '#/components/cv/parts'
import { Board } from '#/components/ai-training/Board'
import { ImportPanel } from '#/components/ai-training/ImportPanel'
import {
  KENYA,
  KENYA_LABELS,
  NO_FILTERS,
  PLATFORM_LINKS,
  TIERS,
  filterEntries,
  needsAction,
  sortEntries,
} from '#/lib/ai-training'
import type { Entry, EntryInput, Filters, Kenya, Tier } from '#/lib/ai-training'
import type { ImportRow } from '#/lib/ai-training-import'
import {
  importEntries,
  listEntries,
  removeEntry,
  saveEntry,
} from '#/lib/ai-training-api'
import { useMe } from '#/lib/useMe'

type Search = { view?: 'board' | 'list'; edit?: string }

export const Route = createFileRoute('/_app/admin/ai-training')({
  validateSearch: (search: Record<string, unknown>): Search => ({
    view: search.view === 'list' ? 'list' : undefined,
    edit:
      typeof search.edit === 'string' && /^[0-9a-f-]{36}$/.test(search.edit)
        ? search.edit
        : undefined,
  }),
  head: () => ({ meta: [{ title: 'AI training | Jobmigo' }] }),
  component: AiTrainingPage,
})

export const KEY = ['ai-training']

const saveSentence = (code: string) =>
  code === 'validation_failed'
    ? 'Give the platform a name, and start the link with https://.'
    : 'That did not save. Try again.'

function AiTrainingPage() {
  const me = useMe()
  const navigate = useNavigate()
  const signedOut = me.data?.ok === false && me.data.code === 'unauthorized'
  const allowed =
    me.data?.ok === true &&
    (me.data.me.staff?.permissions.includes('jobs.write') ?? false)

  useEffect(() => {
    if (signedOut) void navigate({ to: '/sign-in' })
  }, [signedOut, navigate])

  if (me.isPending || signedOut) {
    return <div aria-busy="true" className="h-40 animate-pulse" />
  }
  if (!allowed) {
    return (
      <div className="mx-auto max-w-[1100px]">
        <Problem
          title="This page is for staff"
          body="Your account may not use the AI training tracker."
        >
          <Link to="/settings" className={BTN}>
            Back to Settings
          </Link>
        </Problem>
      </div>
    )
  }
  return <Tracker />
}

function Tracker() {
  const client = useQueryClient()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const view = search.view ?? 'board'
  const editing = search.edit ?? null
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const refresh = () => client.invalidateQueries({ queryKey: KEY })
  const setSearch = (patch: Search) =>
    void navigate({ search: (s) => ({ ...s, ...patch }), replace: true })

  const list = useQuery({
    queryKey: KEY,
    retry: false,
    queryFn: async () => {
      const r = await listEntries()
      if (!r.ok) throw new Error(r.code)
      return r.data.entries
    },
  })
  const save = useMutation({
    mutationFn: async (input: EntryInput & { id?: string }) => {
      const r = await saveEntry(input)
      if (!r.ok) throw new Error(r.code)
    },
    onSuccess: async () => {
      await refresh()
      setAdding(false)
      setSearch({ edit: undefined })
    },
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const r = await removeEntry(id)
      if (!r.ok) throw new Error(r.code)
    },
    onSuccess: refresh,
  })
  const bulk = useMutation({
    mutationFn: async (rows: ImportRow[]) => {
      const r = await importEntries(rows)
      if (!r.ok) throw new Error(r.code)
      return r.data
    },
    onSuccess: refresh,
  })

  const openEdit = (id: string | null) => {
    save.reset()
    setAdding(false)
    setSearch({ edit: id ?? undefined })
  }
  const form = (title: string, entry?: Entry) => (
    <EntryForm
      key={entry?.id ?? 'new'}
      title={title}
      initial={entry}
      busy={save.isPending}
      problem={save.isError ? saveSentence(save.error.message) : null}
      onSave={(input) => save.mutate({ ...input, id: entry?.id })}
      onCancel={() => {
        setAdding(false)
        openEdit(null)
      }}
    />
  )
  const entries = list.data ?? []
  // en-CA writes dates as YYYY-MM-DD, in the person's own time zone.
  const today = new Date().toLocaleDateString('en-CA')
  const shown = sortEntries(filterEntries(entries, filters, today))
  const edited = editing ? entries.find((e) => e.id === editing) : undefined
  const set = (patch: Partial<Filters>) =>
    setFilters((current) => ({ ...current, ...patch }))

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
            AI training
          </h1>
          <p className="mt-1.5 text-sm text-faint">
            Every platform by tier and stage, and what to do next.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={BTN}
            onClick={() => {
              bulk.reset()
              setImporting((v) => !v)
            }}
          >
            Add many
          </button>
          <button
            type="button"
            className={BTN_PRIMARY}
            onClick={() => {
              openEdit(null)
              setAdding(true)
            }}
          >
            Add
          </button>
        </div>
      </header>

      {importing ? (
        <ImportPanel
          busy={bulk.isPending}
          result={bulk.data ?? null}
          failed={bulk.isError}
          onImport={(rows) => bulk.mutate(rows)}
          onClose={() => setImporting(false)}
        />
      ) : null}
      {adding ? form('Add a platform or role') : null}
      {edited ? form(`Edit ${edited.platform}`, edited) : null}

      {list.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse" />
      ) : list.isError ? (
        <Problem title="Your list did not load" body="Check your connection.">
          <button type="button" className={BTN} onClick={() => list.refetch()}>
            Try again
          </button>
        </Problem>
      ) : entries.length === 0 ? (
        <p className="text-sm text-muted">
          Nothing tracked yet. Use Add many to load your sorted list.
        </p>
      ) : (
        <>
          <FilterBar
            filters={filters}
            entries={entries}
            today={today}
            view={view}
            onChange={set}
            onView={(v) => setSearch({ view: v === 'board' ? undefined : v })}
          />
          {shown.length === 0 ? (
            <p className="text-sm text-muted">Nothing matches.</p>
          ) : view === 'board' ? (
            <Board entries={shown} today={today} onOpen={openEdit} />
          ) : (
            <ul className="flex max-w-[720px] flex-col gap-3">
              {shown.map((entry) => (
                <EntryCard
                  key={entry.id}
                  entry={entry}
                  today={today}
                  busy={remove.isPending}
                  onEdit={() => openEdit(entry.id)}
                  onDelete={() => remove.mutate(entry.id)}
                />
              ))}
            </ul>
          )}
        </>
      )}
      {remove.isError ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          That did not delete. Try again.
        </p>
      ) : null}

      <section aria-labelledby="look" className="mt-2">
        <h2 id="look" className="font-display text-lg font-bold text-ink">
          Look for new roles
        </h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {PLATFORM_LINKS.map((p) => (
            <li key={p.name}>
              <a
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${p.name} (opens in a new tab)`}
                className={BTN}
              >
                {p.name}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

const SELECT =
  'min-h-11 rounded-lg border border-border bg-surface px-3 text-sm text-ink'

function FilterBar({
  filters,
  entries,
  today,
  view,
  onChange,
  onView,
}: {
  filters: Filters
  entries: readonly Entry[]
  today: string
  view: 'board' | 'list'
  onChange: (patch: Partial<Filters>) => void
  onView: (view: 'board' | 'list') => void
}) {
  const action = entries.filter((e) => needsAction(e, today)).length
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="View" className="flex gap-1">
        {(['board', 'list'] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            className={view === v ? BTN_PRIMARY : BTN}
            onClick={() => onView(v)}
          >
            {v === 'board' ? 'Board' : 'List'}
          </button>
        ))}
      </div>
      <button
        type="button"
        aria-pressed={filters.needsAction}
        className={filters.needsAction ? BTN_PRIMARY : BTN}
        onClick={() => onChange({ needsAction: !filters.needsAction })}
      >
        Needs action ({action})
      </button>
      <label className="sr-only" htmlFor="tier">
        Tier
      </label>
      <select
        id="tier"
        className={SELECT}
        value={filters.tier}
        onChange={(e) =>
          onChange({ tier: e.target.value as Tier | 'none' | 'all' })
        }
      >
        <option value="all">All tiers</option>
        {TIERS.map((t) => (
          <option key={t} value={t}>
            Tier {t} ({entries.filter((e) => e.tier === t).length})
          </option>
        ))}
        <option value="none">No tier</option>
      </select>
      <label className="sr-only" htmlFor="kenya">
        Kenya
      </label>
      <select
        id="kenya"
        className={SELECT}
        value={filters.kenya}
        onChange={(e) => onChange({ kenya: e.target.value as Kenya | 'all' })}
      >
        <option value="all">Kenya: any</option>
        {KENYA.map((k) => (
          <option key={k} value={k}>
            {KENYA_LABELS[k]}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="find">
        Find a platform
      </label>
      <input
        id="find"
        type="search"
        placeholder="Find a platform"
        className={`${SELECT} w-48`}
        value={filters.query}
        onChange={(e) => onChange({ query: e.target.value })}
      />
    </div>
  )
}
