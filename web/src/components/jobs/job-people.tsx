import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN_PRIMARY_SM, Problem } from '#/components/cv/parts'
import { IconButton, IconLink } from '#/components/ui/icon-button'
import { useErrorToast, useNotifications } from '#/lib/notifications'
import {
  addContact,
  changeContact,
  changeMessage,
  draftMessage,
  findContacts,
  getResearch,
  makeBrief,
  removeContact,
  removeMessage,
} from '#/lib/research-api'
import type {
  Channel,
  Contact,
  Message,
  MessageKind,
  Research,
} from '#/lib/research-api'
import { safeHref } from '#/lib/jobs-view'
import {
  CHANNEL_OPTIONS,
  KIND_OPTIONS,
  channelLabel,
  confidenceNote,
  copyText,
  kindLabel,
  messageNeeds,
  orderContacts,
  researchCopy,
} from '#/lib/research-view'

class StepError extends Error {
  readonly code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

const FIELD =
  'min-h-10 rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink'
const CARD =
  'flex flex-col gap-3 rounded-xl border border-border bg-surface p-4'

function ok<T>(result: { ok: true; data: T } | { ok: false; code: string }): T {
  if (!result.ok) throw new StepError(result.code)
  return result.data
}

/** People to write to about this job, and the short messages you send them yourself. */
export function JobPeople({ jobId }: { jobId: string }) {
  const client = useQueryClient()
  const toastError = useErrorToast()
  const { notify } = useNotifications()
  const key = ['research', jobId]

  const research = useQuery({
    queryKey: key,
    queryFn: async () => ok(await getResearch(jobId)),
    retry: false,
  })
  const refresh = () => client.invalidateQueries({ queryKey: key })
  const fail = (error: unknown) =>
    toastError(
      researchCopy(error instanceof StepError ? error.code : 'unexpected').body,
    )

  const brief = useMutation({
    mutationFn: async () => ok(await makeBrief(jobId)),
    onSuccess: refresh,
    onError: fail,
  })
  const find = useMutation({
    mutationFn: async () => ok(await findContacts(jobId)),
    onSuccess: async (found) => {
      await refresh()
      notify({
        key: `found:${Date.now()}`,
        tone: found.length > 0 ? 'good' : 'ask',
        text:
          found.length > 0
            ? `Found ${found.length} ${found.length === 1 ? 'person' : 'people'}. Check each one, then confirm the ones you want to write to.`
            : 'No new people found for this company. You can add someone yourself.',
      })
    },
    onError: fail,
  })
  const add = useMutation({
    mutationFn: async (c: {
      name: string
      role?: string
      email?: string
      link?: string
    }) => ok(await addContact(jobId, c)),
    onSuccess: refresh,
    onError: fail,
  })
  const change = useMutation({
    mutationFn: async (input: {
      id: string
      change: Parameters<typeof changeContact>[2]
    }) => ok(await changeContact(jobId, input.id, input.change)),
    onSuccess: refresh,
    onError: fail,
  })
  const remove = useMutation({
    mutationFn: async (id: string) => ok(await removeContact(jobId, id)),
    onSuccess: refresh,
    onError: fail,
  })
  const draft = useMutation({
    mutationFn: async (input: {
      id: string
      kind: MessageKind
      channel: Channel
      referredBy?: string
    }) =>
      ok(
        await draftMessage(jobId, input.id, {
          kind: input.kind,
          channel: input.channel,
          ...(input.referredBy ? { referredBy: input.referredBy } : {}),
        }),
      ),
    onSuccess: refresh,
    onError: fail,
  })
  const edit = useMutation({
    mutationFn: async (input: {
      id: string
      change: Parameters<typeof changeMessage>[2]
    }) => ok(await changeMessage(jobId, input.id, input.change)),
    onSuccess: refresh,
    onError: fail,
  })
  const discard = useMutation({
    mutationFn: async (id: string) => ok(await removeMessage(jobId, id)),
    onSuccess: refresh,
    onError: fail,
  })

  if (research.isPending) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading people"
        className="h-24 animate-pulse rounded-xl bg-surface-sunken"
      />
    )
  }
  if (research.isError) {
    const copy = researchCopy(
      research.error instanceof StepError ? research.error.code : 'unexpected',
    )
    return (
      <Problem title={copy.title} body={copy.body}>
        <button
          type="button"
          className={BTN_PRIMARY_SM}
          onClick={() => void research.refetch()}
        >
          Try again
        </button>
      </Problem>
    )
  }

  const data: Research = research.data
  const people = orderContacts(data.contacts)
  const nameOf = (id: string | null) =>
    data.contacts.find((c) => c.id === id)?.name ?? null

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted">
        Write to a real person, not into a void. We never guess email addresses,
        and nothing is sent for you: you copy a message and send it yourself.
      </p>

      <BriefCard
        research={data}
        working={brief.isPending}
        onMake={() => brief.mutate()}
      />

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-ink">People</h3>
          {data.hunter.available ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-faint">
                {data.hunter.used} of {data.hunter.limit} lookups used this
                month
              </span>
              <IconButton
                small
                icon="search"
                label="Find hiring contacts at this company"
                tip={find.isPending ? 'Looking…' : 'Find hiring contacts'}
                showLabel
                disabled={find.isPending}
                onClick={() => find.mutate()}
              />
            </div>
          ) : null}
        </div>

        {people.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border-strong p-4 text-sm text-muted">
            No one yet. Add a recruiter or a hiring manager you found, for
            example on the company’s site or LinkedIn.
            {data.hunter.available
              ? ' Or let us look for hiring contacts at this company.'
              : ''}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {people.map((person) => (
              <PersonCard
                key={person.id}
                person={person}
                busy={change.isPending || remove.isPending}
                drafting={draft.isPending && draft.variables.id === person.id}
                onConfirm={(on) =>
                  change.mutate({ id: person.id, change: { confirmed: on } })
                }
                onRemove={() => remove.mutate(person.id)}
                onDraft={(kind, channel, referredBy) =>
                  draft.mutate({ id: person.id, kind, channel, referredBy })
                }
              />
            ))}
          </ul>
        )}

        <AddPerson
          busy={add.isPending}
          onAdd={(c, done) => add.mutate(c, { onSuccess: done })}
        />
      </div>

      {data.outreach.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h3 className="font-display text-base font-bold text-ink">
            Messages
          </h3>
          <ul className="flex flex-col gap-3">
            {data.outreach.map((m) => (
              <MessageCard
                key={m.id}
                message={m}
                to={nameOf(m.contactId)}
                busy={edit.isPending || discard.isPending}
                onSave={(body, subject) =>
                  edit.mutate({ id: m.id, change: { body, subject } })
                }
                onSent={(sent) =>
                  edit.mutate({
                    id: m.id,
                    change: { status: sent ? 'sent' : 'draft' },
                  })
                }
                onReplied={(replied) =>
                  edit.mutate({ id: m.id, change: { replied } })
                }
                onDiscard={() => discard.mutate(m.id)}
                onCopied={() =>
                  notify({
                    key: `copied:${Date.now()}`,
                    tone: 'good',
                    text: 'Copied. Paste it into your email or message.',
                  })
                }
              />
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

function BriefCard({
  research,
  working,
  onMake,
}: {
  research: Research
  working: boolean
  onMake: () => void
}) {
  const brief = research.brief
  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-bold text-ink">
          About the company
        </h3>
        <IconButton
          small
          icon={brief ? 'refresh' : 'file'}
          label={brief ? 'Write the brief again' : 'Brief me on this company'}
          tip={working ? 'Writing…' : brief ? 'Write again' : 'Brief me'}
          showLabel={!brief}
          disabled={working}
          onClick={onMake}
        />
      </div>
      {working ? (
        <p role="status" className="text-xs text-muted">
          Writing the brief. This can take a minute.
        </p>
      ) : null}
      {brief === null ? (
        <p className="text-sm text-muted">
          A short brief from what the posting says, with the posting’s own words
          beside each point. Nothing is added from outside the posting.
        </p>
      ) : (
        <>
          <p className="text-sm text-ink">{brief.summary}</p>
          {brief.points.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {brief.points.map((p) => (
                <li key={p.quote} className="text-sm text-ink">
                  {p.text}
                  <span className="block text-xs text-faint">
                    The posting says: “{p.quote}”
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {brief.questions.length > 0 ? (
            <div>
              <p className="text-sm font-bold text-ink">
                Questions you could ask
              </p>
              <ul className="mt-1 list-disc pl-5 text-sm text-muted">
                {brief.questions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}

function PersonCard({
  person,
  busy,
  drafting,
  onConfirm,
  onRemove,
  onDraft,
}: {
  person: Contact
  busy: boolean
  drafting: boolean
  onConfirm: (on: boolean) => void
  onRemove: () => void
  onDraft: (kind: MessageKind, channel: Channel, referredBy?: string) => void
}) {
  const [kind, setKind] = useState<MessageKind>('intro')
  const [referrer, setReferrer] = useState('')
  const [channel, setChannel] = useState<Channel>(
    person.email ? 'email' : 'linkedin',
  )
  const link = safeHref(person.link ?? person.sourceUrl)
  const note = confidenceNote(person)
  return (
    <li className={CARD}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-bold text-ink">{person.name}</p>
          {person.role ? (
            <p className="text-sm text-muted">{person.role}</p>
          ) : null}
          {person.email ? (
            <p className="break-all text-sm text-ink">
              {person.email}
              {note ? (
                <span className="ml-2 text-xs text-faint">
                  {note} ({person.emailConfidence}%)
                </span>
              ) : null}
            </p>
          ) : null}
          <p className="text-xs text-faint">
            {person.source === 'hunter'
              ? 'Found by Hunter. Check it before you use it.'
              : 'Added by you.'}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <IconButton
            small
            icon="check"
            tone={person.confirmed ? 'primary' : 'quiet'}
            label={
              person.confirmed
                ? `${person.name} is confirmed. Tap to unconfirm`
                : `Confirm ${person.name}`
            }
            tip={person.confirmed ? 'Confirmed' : 'Confirm'}
            pressed={person.confirmed}
            disabled={busy}
            onClick={() => onConfirm(!person.confirmed)}
          />
          {link !== null ? (
            <IconLink
              small
              icon="external"
              label={`Open the page for ${person.name}`}
              tip="Open the page"
              href={link}
            />
          ) : null}
          <IconButton
            small
            icon="trash"
            tone="danger"
            label={`Remove ${person.name}`}
            tip="Remove"
            disabled={busy}
            onClick={onRemove}
          />
        </div>
      </div>
      {person.confirmed ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs font-bold text-muted">
            Message
            <select
              className={FIELD}
              value={kind}
              onChange={(e) => setKind(e.target.value as MessageKind)}
            >
              {KIND_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-bold text-muted">
            Through
            <select
              className={FIELD}
              value={channel}
              onChange={(e) => setChannel(e.target.value as Channel)}
            >
              {CHANNEL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {kind === 'intro' ? (
            <label className="flex flex-col gap-1 text-xs font-bold text-muted">
              Who suggested you write? (optional)
              <input
                className={FIELD}
                value={referrer}
                maxLength={80}
                onChange={(e) => setReferrer(e.target.value)}
              />
            </label>
          ) : null}
          <button
            type="button"
            className={BTN_PRIMARY_SM}
            disabled={drafting}
            onClick={() =>
              onDraft(
                kind,
                channel,
                kind === 'intro' && referrer.trim()
                  ? referrer.trim()
                  : undefined,
              )
            }
          >
            {drafting ? 'Writing…' : 'Write a message'}
            <span className="sr-only"> to {person.name}</span>
          </button>
          {drafting ? (
            <span role="status" className="text-xs text-muted">
              Writing your message. This can take a minute.
            </span>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted">
          Confirm this person to write to them.
        </p>
      )}
    </li>
  )
}

function AddPerson({
  busy,
  onAdd,
}: {
  busy: boolean
  onAdd: (
    c: { name: string; role?: string; email?: string; link?: string },
    done: () => void,
  ) => void
}) {
  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [email, setEmail] = useState('')
  const [link, setLink] = useState('')
  const [open, setOpen] = useState(false)
  const reset = () => {
    setName('')
    setRole('')
    setEmail('')
    setLink('')
    setOpen(false)
  }
  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="text-sm text-muted"
    >
      <summary className="inline-flex min-h-10 cursor-pointer items-center gap-2 font-semibold text-accent-soft-ink">
        Add someone you found
      </summary>
      <form
        className="mt-2 grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (name.trim() === '') return
          onAdd(
            {
              name: name.trim(),
              ...(role.trim() ? { role: role.trim() } : {}),
              ...(email.trim() ? { email: email.trim() } : {}),
              ...(link.trim() ? { link: link.trim() } : {}),
            },
            reset,
          )
        }}
      >
        <label className="flex flex-col gap-1 text-xs font-bold text-muted">
          Name
          <input
            className={FIELD}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold text-muted">
          Their role (optional)
          <input
            className={FIELD}
            value={role}
            maxLength={80}
            onChange={(e) => setRole(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold text-muted">
          Their email, if you know it (optional)
          <input
            className={FIELD}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold text-muted">
          A link to their page (optional)
          <input
            className={FIELD}
            type="url"
            value={link}
            placeholder="https://"
            onChange={(e) => setLink(e.target.value)}
          />
        </label>
        <div className="sm:col-span-2">
          <button
            type="submit"
            className={BTN_PRIMARY_SM}
            disabled={busy || name.trim() === ''}
          >
            {busy ? 'Adding…' : 'Add this person'}
          </button>
        </div>
      </form>
    </details>
  )
}

function MessageCard({
  message,
  to,
  busy,
  onSave,
  onSent,
  onReplied,
  onDiscard,
  onCopied,
}: {
  message: Message
  to: string | null
  busy: boolean
  onSave: (body: string, subject: string) => void
  onSent: (sent: boolean) => void
  onReplied: (replied: boolean) => void
  onDiscard: () => void
  onCopied: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(message.body)
  const [subject, setSubject] = useState(message.subject ?? '')
  const needs = messageNeeds(message)
  const sent = message.status === 'sent'

  async function copy() {
    try {
      await navigator.clipboard.writeText(copyText(message))
      onCopied()
    } catch {
      // Clipboard can be blocked; the text is on the page to select.
    }
  }

  return (
    <li className={CARD}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-ink">
            {kindLabel(message.kind)}
            {to ? ` · to ${to}` : ' · to someone you removed'}
          </p>
          <p className="text-xs text-faint">
            {channelLabel(message.channel)}
            {message.edited ? ' · edited by you' : ''}
            {sent && message.sentAt
              ? ` · sent ${new Date(message.sentAt).toLocaleDateString()}`
              : ' · not sent yet'}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <IconButton
            small
            icon="copy"
            label="Copy this message"
            tip="Copy"
            onClick={() => void copy()}
          />
          {!sent ? (
            <IconButton
              small
              icon={editing ? 'x' : 'pencil'}
              tone="ghost"
              label={editing ? 'Stop editing' : 'Edit this message'}
              tip={editing ? 'Stop editing' : 'Edit'}
              onClick={() => {
                setEditing((v) => !v)
                setText(message.body)
                setSubject(message.subject ?? '')
              }}
            />
          ) : null}
          <IconButton
            small
            icon={sent ? 'undo' : 'check'}
            tone={sent ? 'quiet' : 'primary'}
            label={sent ? 'Mark as not sent' : 'I sent this'}
            tip={sent ? 'Not sent' : 'I sent it'}
            disabled={busy}
            onClick={() => onSent(!sent)}
          />
          <IconButton
            small
            icon="trash"
            tone="ghost-danger"
            label="Delete this message"
            tip="Delete"
            disabled={busy}
            onClick={onDiscard}
          />
        </div>
      </div>
      {editing ? (
        <div className="flex flex-col gap-2">
          {message.channel === 'email' ? (
            <input
              className={FIELD}
              aria-label="Subject"
              value={subject}
              maxLength={120}
              onChange={(e) => setSubject(e.target.value)}
            />
          ) : null}
          <textarea
            className={`${FIELD} min-h-40 py-2`}
            aria-label="Message"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div>
            <button
              type="button"
              className={BTN_PRIMARY_SM}
              disabled={busy || text.trim() === ''}
              onClick={() => {
                onSave(text, subject)
                setEditing(false)
              }}
            >
              Save changes
            </button>
          </div>
        </div>
      ) : (
        <>
          {message.subject ? (
            <p className="text-sm font-bold text-ink">
              Subject: {message.subject}
            </p>
          ) : null}
          <p className="whitespace-pre-line break-words text-sm text-ink">
            {message.body}
          </p>
        </>
      )}
      {sent ? (
        <div className="flex flex-wrap items-center gap-3">
          {message.repliedAt ? (
            <p className="text-sm font-bold text-ink">
              Replied {new Date(message.repliedAt).toLocaleDateString()}
            </p>
          ) : null}
          <button
            type="button"
            className="inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-ink underline"
            disabled={busy}
            onClick={() => onReplied(!message.repliedAt)}
          >
            {message.repliedAt ? 'Undo reply' : 'Got a reply'}
          </button>
        </div>
      ) : null}
      {needs.length > 0 ? (
        <ul className="rounded-lg bg-warn-bg px-3 py-2 text-xs text-warn-ink">
          {needs.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-faint">
          Every claim traces to a fact you confirmed. Read it before you send.
        </p>
      )}
    </li>
  )
}
