import { useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY, Problem } from '#/components/cv/parts'
import { Thread } from '#/components/support/Thread'
import { staffReply, staffTickets } from '#/lib/support-api'
import { useMe } from '#/lib/useMe'

export const Route = createFileRoute('/_app/admin/support')({
  head: () => ({ meta: [{ title: 'Support | Jobmigo' }] }),
  component: StaffSupport,
})

const CARD = 'rounded-2xl border border-border bg-surface p-5'

function StaffSupport() {
  const me = useMe()
  const client = useQueryClient()
  const [draft, setDraft] = useState<Record<string, string>>({})
  const perms =
    me.data?.ok === true ? (me.data.me.staff?.permissions ?? []) : []
  const reader = perms.includes('tickets.read')
  const writer = perms.includes('tickets.reply')

  const list = useQuery({
    queryKey: ['staff-tickets'],
    enabled: reader,
    retry: false,
    queryFn: async () => {
      const r = await staffTickets()
      if (!r.ok) throw new Error(r.code)
      return r.data.tickets
    },
  })
  const reply = useMutation({
    mutationFn: async (input: {
      ticketId: string
      body?: string
      close?: boolean
    }) => {
      const r = await staffReply(input)
      if (!r.ok) throw new Error(r.code)
    },
    onSuccess: async (_d, input) => {
      setDraft((s) => ({ ...s, [input.ticketId]: '' }))
      await client.invalidateQueries({ queryKey: ['staff-tickets'] })
    },
  })

  if (me.isPending)
    return <div aria-busy="true" className="h-40 animate-pulse" />
  if (!reader) {
    return (
      <div className="mx-auto max-w-[720px]">
        <Problem
          title="This page is for staff"
          body="Your account may not read support."
        >
          <Link to="/settings" className={BTN}>
            Back to Settings
          </Link>
        </Problem>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5">
      <header>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
          Support
        </h1>
        <p className="mt-1.5 text-sm text-faint">
          Open tickets first. Your answer is emailed to the person.
        </p>
      </header>
      {list.data?.length === 0 ? (
        <p className="text-sm text-muted">Nothing waiting.</p>
      ) : null}
      {list.data?.map((t) => (
        <section key={t.id} className={CARD}>
          <h2 className="break-words font-display text-lg font-bold text-ink">
            {t.subject}
          </h2>
          <p className="break-words text-xs font-bold text-faint">
            {t.email} · {t.status === 'open' ? 'Waiting for us' : 'We answered'}
          </p>
          <Thread messages={t.messages} you="staff" />
          {writer ? (
            <form
              className="mt-3 flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                const body = (draft[t.id] ?? '').trim()
                if (body) reply.mutate({ ticketId: t.id, body })
              }}
            >
              <textarea
                aria-label={`Answer about ${t.subject}`}
                className="min-h-20 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm"
                maxLength={4000}
                value={draft[t.id] ?? ''}
                onChange={(e) =>
                  setDraft((s) => ({ ...s, [t.id]: e.target.value }))
                }
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className={BTN_PRIMARY}
                  disabled={reply.isPending || !(draft[t.id] ?? '').trim()}
                >
                  Answer
                </button>
                <button
                  type="button"
                  className={BTN}
                  disabled={reply.isPending}
                  onClick={() => reply.mutate({ ticketId: t.id, close: true })}
                >
                  Close
                </button>
              </div>
            </form>
          ) : null}
        </section>
      ))}
      {reply.isError ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          That did not work. Nothing changed.
        </p>
      ) : null}
    </div>
  )
}
