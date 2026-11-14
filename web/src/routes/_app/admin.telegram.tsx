import { useEffect, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { BTN, BTN_PRIMARY_SM, Problem } from '#/components/cv/parts'
import { IconButton, IconLink } from '#/components/ui/icon-button'
import { addJob } from '#/lib/jobs-api'
import { useErrorToast, useNotifications } from '#/lib/notifications'
import { addContact } from '#/lib/research-api'
import { searchTelegram } from '#/lib/telegram-api'
import type { TelegramPost, TelegramResult } from '#/lib/telegram-api'
import {
  DEFAULT_KEYWORDS,
  checkSearch,
  firstHandle,
  jobDraft,
  whenPosted,
} from '#/lib/telegram-view'
import { useMe } from '#/lib/useMe'

export const Route = createFileRoute('/_app/admin/telegram')({
  head: () => ({ meta: [{ title: 'Telegram jobs | Jobmigo' }] }),
  component: TelegramPage,
})

const FIELD =
  'min-h-11 rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink'
const STORE = 'jobmigo.telegram.search'

function remembered(): { channels: string; keywords: string } {
  try {
    const raw = localStorage.getItem(STORE)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (typeof parsed === 'object' && parsed !== null) {
      const p = parsed as { channels?: unknown; keywords?: unknown }
      return {
        channels: typeof p.channels === 'string' ? p.channels : '',
        keywords:
          typeof p.keywords === 'string' ? p.keywords : DEFAULT_KEYWORDS,
      }
    }
  } catch {
    // Storage can be blocked; the form still works.
  }
  return { channels: '', keywords: DEFAULT_KEYWORDS }
}

function TelegramPage() {
  const me = useMe()
  const navigate = useNavigate()
  const toastError = useErrorToast()
  const signedOut = me.data?.ok === false && me.data.code === 'unauthorized'
  const staff =
    me.data?.ok === true &&
    (me.data.me.staff?.permissions.includes('jobs.write') ?? false)
  const [channels, setChannels] = useState('')
  const [keywords, setKeywords] = useState(DEFAULT_KEYWORDS)
  const [days, setDays] = useState(14)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<TelegramResult | null>(null)

  useEffect(() => {
    const saved = remembered()
    setChannels(saved.channels)
    setKeywords(saved.keywords)
  }, [])
  useEffect(() => {
    if (signedOut) void navigate({ to: '/sign-in' })
  }, [signedOut, navigate])

  async function run() {
    const checked = checkSearch(channels, keywords)
    if (!checked.ok) {
      setError(checked.error)
      return
    }
    setError(null)
    setBusy(true)
    try {
      localStorage.setItem(STORE, JSON.stringify({ channels, keywords }))
    } catch {
      // Not remembering is fine.
    }
    const found = await searchTelegram({
      channels: checked.channels,
      keywords: checked.keywords,
      days,
    })
    setBusy(false)
    if (!found.ok) {
      toastError(
        found.code === 'permission_denied'
          ? 'Your account may not search Telegram.'
          : 'We could not search just now. Try again in a moment.',
      )
      return
    }
    setResult(found.data)
  }

  if (me.isPending || signedOut) {
    return (
      <div aria-busy="true" aria-label="Loading" className="animate-pulse">
        <div className="h-9 w-1/3 rounded-md bg-surface-sunken" />
      </div>
    )
  }
  if (!staff) {
    return (
      <div className="mx-auto flex max-w-[720px] flex-col gap-3">
        <Problem
          title="This page is for staff"
          body="Searching Telegram for jobs is limited to staff. Your account has no staff role that allows it."
        >
          <Link to="/settings" className={BTN}>
            Back to Settings
          </Link>
        </Problem>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-5">
      <header>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
          Telegram jobs
        </h1>
        <p className="mt-1.5 text-sm text-faint">
          Searches the public web pages of the channels you list, for the words
          you choose, and shows who posted each job. Staff only. Nothing is
          stored until you save a job.
        </p>
      </header>

      <form
        className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5"
        onSubmit={(event) => {
          event.preventDefault()
          void run()
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
          Public channels, one per line
          <textarea
            className={`${FIELD} min-h-28 py-2 font-normal`}
            value={channels}
            placeholder={'name_of_a_public_channel\nt.me/another_channel'}
            onChange={(e) => setChannels(e.target.value)}
          />
          <span className="text-[13px] font-normal text-faint">
            Only channels with a public page can be read. Add the ones you
            follow.
          </span>
        </label>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex min-w-56 flex-1 flex-col gap-1.5 text-sm font-bold text-ink">
            Words to look for
            <input
              className={`${FIELD} font-normal`}
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
            Posted in the last
            <select
              className={`${FIELD} font-normal`}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              {[3, 7, 14, 30].map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={BTN_PRIMARY_SM} disabled={busy}>
            {busy ? 'Searching…' : 'Search'}
          </button>
        </div>
        {error !== null ? (
          <p role="alert" className="text-sm font-bold text-bad-ink">
            {error}
          </p>
        ) : null}
      </form>

      {result !== null ? (
        <section aria-labelledby="results" className="flex flex-col gap-3">
          <h2
            id="results"
            className="font-display text-xl font-bold tracking-tight text-ink"
          >
            {result.posts.length === 0
              ? 'No matching posts'
              : `${result.posts.length} ${result.posts.length === 1 ? 'post' : 'posts'}`}
          </h2>
          {result.problems.length > 0 ? (
            <ul className="rounded-xl bg-neutral-bg px-4 py-3 text-[13px] text-neutral-ink">
              {result.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : null}
          <ul className="flex flex-col gap-3">
            {result.posts.map((post) => (
              <PostCard key={post.url} post={post} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

function PostCard({ post }: { post: TelegramPost }) {
  const toastError = useErrorToast()
  const { notify } = useNotifications()
  const draft = jobDraft(post)
  const [open, setOpen] = useState(false)
  const [company, setCompany] = useState(draft.company)
  const [title, setTitle] = useState(draft.title)
  const [saving, setSaving] = useState(false)
  const [savedId, setSavedId] = useState<string | null>(null)
  const handle = firstHandle(post)

  async function save() {
    if (company.trim() === '' || title.trim() === '') {
      toastError('Give the job a company and a title first.')
      return
    }
    setSaving(true)
    const job = await addJob({
      company: company.trim(),
      title: title.trim(),
      text: draft.text,
      url: draft.url,
    })
    if (!job.ok) {
      setSaving(false)
      toastError(
        job.code === 'already_exists'
          ? 'You already saved that job.'
          : 'We could not save that job. Nothing changed.',
      )
      return
    }
    // The poster comes with it, with the post as the source, when the post names one.
    if (handle !== null) {
      await addContact(job.data.id, {
        name: handle.name,
        link: handle.link,
      })
    }
    setSaving(false)
    setSavedId(job.data.id)
    notify({
      key: `tg:${job.data.id}`,
      tone: 'good',
      text: handle
        ? `Saved the job and ${handle.name} as a contact.`
        : 'Saved the job.',
      jobId: job.data.id,
    })
  }

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words font-display text-[17px] font-bold text-ink">
            {post.title || 'Untitled post'}
          </h3>
          <p className="text-sm text-muted">
            @{post.channel}
            {post.postedAt ? ` · ${whenPosted(post.postedAt)}` : ''} · matched{' '}
            {post.matched.join(', ')}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <IconLink
            small
            icon="external"
            label={`Open the post in @${post.channel} on Telegram`}
            tip="Open the post"
            href={post.url}
          />
          {savedId === null ? (
            <IconButton
              small
              icon="check"
              tone="primary"
              label={`Save ${post.title} as a job`}
              tip="Save as a job"
              expanded={open}
              onClick={() => setOpen((v) => !v)}
            />
          ) : null}
        </div>
      </div>
      <p className="line-clamp-4 whitespace-pre-line break-words text-sm text-muted">
        {post.text}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-faint">Posted by</span>
        {post.people.length === 0 ? (
          <span className="text-sm text-muted">
            No handle or email in the post. Open the post to see who to contact.
          </span>
        ) : (
          post.people.map((p) => (
            <a
              key={p.value}
              href={p.link}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-border-strong px-3 py-1 text-sm font-semibold text-accent-soft-ink hover:bg-surface-muted"
            >
              {p.value}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ))
        )}
      </div>
      {open && savedId === null ? (
        <form
          className="grid gap-3 rounded-xl bg-surface-muted p-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <label className="flex flex-col gap-1 text-xs font-bold text-muted">
            Company
            <input
              className={FIELD}
              value={company}
              placeholder="The post does not name one"
              onChange={(e) => setCompany(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-bold text-muted">
            Job title
            <input
              className={FIELD}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <div className="sm:col-span-2">
            <button type="submit" className={BTN_PRIMARY_SM} disabled={saving}>
              {saving
                ? 'Saving…'
                : handle
                  ? `Save the job and ${handle.name}`
                  : 'Save the job'}
            </button>
          </div>
        </form>
      ) : null}
      {savedId !== null ? (
        <Link
          to="/jobs/$jobId"
          params={{ jobId: savedId }}
          className="text-sm font-bold text-accent-soft-ink underline"
        >
          Open the saved job
        </Link>
      ) : null}
    </li>
  )
}
