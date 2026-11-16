import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN_PRIMARY } from '#/components/cv/parts'
import { Thread } from '#/components/support/Thread'
import { myTickets, sendSupport, supportSentence } from '#/lib/support-api'
import { useGuest } from '#/lib/useMe'

export const Route = createFileRoute('/_app/support')({
  head: () => ({ meta: [{ title: 'Help | Jobmigo' }] }),
  component: SupportPage,
})

const CARD = 'rounded-2xl border border-border bg-surface p-5'
const FIELD =
  'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm'
const STATUS = {
  open: 'Waiting for us',
  answered: 'We answered',
  closed: 'Closed',
} as const

function SupportPage() {
  const guest = useGuest()
  const client = useQueryClient()
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [reply, setReply] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  const list = useQuery({
    queryKey: ['support'],
    enabled: guest === false,
    retry: false,
    queryFn: async () => {
      const r = await myTickets()
      if (!r.ok) throw new Error(r.code)
      return r.data.tickets
    },
  })
  const send = useMutation({
    mutationFn: async (input: {
      ticketId?: string
      subject?: string
      body: string
    }) => {
      const r = await sendSupport(input)
      if (!r.ok) throw new Error(r.code)
    },
    onSuccess: async (_d, input) => {
      setError('')
      if (input.ticketId) setReply((s) => ({ ...s, [input.ticketId!]: '' }))
      else {
        setSubject('')
        setBody('')
      }
      await client.invalidateQueries({ queryKey: ['support'] })
    },
    onError: (e) => setError(supportSentence(e.message)),
  })

  if (guest === true) {
    return (
      <div className="mx-auto max-w-[640px]">
        <p className={CARD}>Create a free account to write to support.</p>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-5">
      <header>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
          Help
        </h1>
        <p className="mt-1.5 text-sm text-faint">
          Ask a question or tell us what went wrong. We answer here and by
          email.
        </p>
      </header>

      <form
        className={`${CARD} flex flex-col gap-3`}
        onSubmit={(event) => {
          event.preventDefault()
          send.mutate({ subject: subject.trim(), body: body.trim() })
        }}
      >
        <label className="flex flex-col gap-1 text-sm font-bold text-ink">
          What is it about?
          <input
            className={`${FIELD} min-h-11 font-normal`}
            maxLength={120}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold text-ink">
          Tell us more
          <textarea
            className={`${FIELD} min-h-28 font-normal`}
            maxLength={4000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
        {error ? (
          <p role="alert" className="text-sm font-bold text-bad-ink">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          className={`${BTN_PRIMARY} self-start`}
          disabled={send.isPending || !subject.trim() || !body.trim()}
        >
          {send.isPending ? 'Sending…' : 'Send'}
        </button>
      </form>

      {list.data?.map((t) => (
        <section key={t.id} className={CARD}>
          <h2 className="break-words font-display text-lg font-bold text-ink">
            {t.subject}
          </h2>
          <p className="text-xs font-bold text-faint">{STATUS[t.status]}</p>
          <Thread messages={t.messages} you="person" />
          <form
            className="mt-3 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              const text = (reply[t.id] ?? '').trim()
              if (text) send.mutate({ ticketId: t.id, body: text })
            }}
          >
            <input
              aria-label={`Reply about ${t.subject}`}
              className={`${FIELD} min-h-11 flex-1`}
              maxLength={4000}
              placeholder="Write back"
              value={reply[t.id] ?? ''}
              onChange={(e) =>
                setReply((s) => ({ ...s, [t.id]: e.target.value }))
              }
            />
            <button
              type="submit"
              className={BTN_PRIMARY}
              disabled={send.isPending || !(reply[t.id] ?? '').trim()}
            >
              Send
            </button>
          </form>
        </section>
      ))}
    </div>
  )
}
