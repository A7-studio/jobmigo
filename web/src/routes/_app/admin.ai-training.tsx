import { useEffect, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EntryCard } from '#/components/ai-training/EntryCard'
import { EntryForm } from '#/components/ai-training/EntryForm'
import { BTN, BTN_PRIMARY, Problem } from '#/components/cv/parts'
import {
  FILTERS,
  FILTER_LABELS,
  PLATFORM_LINKS,
  filterEntries,
  sortEntries,
} from '#/lib/ai-training'
import type { Entry, EntryInput, Filter } from '#/lib/ai-training'
import { listEntries, removeEntry, saveEntry } from '#/lib/ai-training-api'
import { useMe } from '#/lib/useMe'

export const Route = createFileRoute('/_app/admin/ai-training')({
  head: () => ({ meta: [{ title: 'AI training | Jobmigo' }] }),
  component: AiTrainingPage,
})

const KEY = ['ai-training']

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
      <div className="mx-auto max-w-[720px]">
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
  const [filter, setFilter] = useState<Filter>('all')
  /** The id being edited, "new" for the add form, or null. */
  const [editing, setEditing] = useState<string | null>(null)
  const refresh = () => client.invalidateQueries({ queryKey: KEY })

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
      setEditing(null)
    },
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const r = await removeEntry(id)
      if (!r.ok) throw new Error(r.code)
    },
    onSuccess: refresh,
  })

  const open = (which: string | null) => {
    save.reset()
    setEditing(which)
  }
  const form = (title: string, entry?: Entry) => (
    <EntryForm
      title={title}
      initial={entry}
      busy={save.isPending}
      problem={save.isError ? saveSentence(save.error.message) : null}
      onSave={(input) => save.mutate({ ...input, id: entry?.id })}
      onCancel={() => open(null)}
    />
  )
  const entries = list.data ?? []
  const shown = sortEntries(filterEntries(entries, filter))
  // en-CA writes dates as YYYY-MM-DD, in the person's own time zone.
  const today = new Date().toLocaleDateString('en-CA')

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
            AI training
          </h1>
          <p className="mt-1.5 text-sm text-faint">
            Every platform and role, where it stands and what to do next.
          </p>
        </div>
        {editing !== 'new' ? (
          <button
            type="button"
            className={BTN_PRIMARY}
            onClick={() => open('new')}
          >
            Add
          </button>
        ) : null}
      </header>

      {editing === 'new' ? form('Add a platform or role') : null}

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
          Nothing tracked yet. Add the first platform you applied to.
        </p>
      ) : (
        <>
          <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                className={filter === f ? BTN_PRIMARY : BTN}
                onClick={() => setFilter(f)}
              >
                {FILTER_LABELS[f]} ({filterEntries(entries, f).length})
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="text-sm text-muted">Nothing here yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {shown.map((entry) =>
                editing === entry.id ? (
                  <li key={entry.id}>
                    {form(`Edit ${entry.platform}`, entry)}
                  </li>
                ) : (
                  <EntryCard
                    key={entry.id}
                    entry={entry}
                    today={today}
                    busy={remove.isPending}
                    onEdit={() => open(entry.id)}
                    onDelete={() => remove.mutate(entry.id)}
                  />
                ),
              )}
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
