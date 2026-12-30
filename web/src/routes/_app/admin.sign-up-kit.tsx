import { useEffect, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY, BTN_SM, Problem } from '#/components/cv/parts'
import { listCvs } from '#/lib/cv-api'
import { getDetails } from '#/lib/extension-api'
import {
  EXTRA_ANSWER_MAX,
  EXTRA_QUESTION_MAX,
  KIT_FIELDS,
  MAX_EXTRAS,
  filledFields,
  kitText,
} from '#/lib/sign-up-kit'
import type { Kit, KitContact, KitKey } from '#/lib/sign-up-kit'
import { getKit, saveKit } from '#/lib/sign-up-kit-api'
import { useMe } from '#/lib/useMe'

export const Route = createFileRoute('/_app/admin/sign-up-kit')({
  head: () => ({ meta: [{ title: 'Sign-up kit | Jobmigo' }] }),
  component: SignUpKitPage,
})

const KEY = ['sign-up-kit']
const FIELD =
  'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm font-normal text-ink'
const CARD = 'rounded-2xl border border-border bg-surface p-5'

function SignUpKitPage() {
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
  if (!allowed || me.data?.ok !== true) {
    return (
      <div className="mx-auto max-w-[820px]">
        <Problem
          title="This page is for staff"
          body="Your account may not use the sign-up kit."
        >
          <Link to="/settings" className={BTN}>
            Back to Settings
          </Link>
        </Problem>
      </div>
    )
  }
  return <KitEditor email={me.data.me.email} />
}

/**
 * Copy to the clipboard. Some browsers and embedded views refuse the clipboard API, so
 * fall back to selecting a hidden text box and the older copy command.
 */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.setAttribute('readonly', '')
    box.style.position = 'fixed'
    box.style.opacity = '0'
    document.body.appendChild(box)
    box.select()
    try {
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      box.remove()
    }
  }
}

/** A button that copies `text` and says so for two seconds. */
function CopyButton({
  text,
  label,
  idle = 'Copy',
}: {
  text: string
  label: string
  idle?: string
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (state === 'idle') return
    const t = setTimeout(() => setState('idle'), 2000)
    return () => clearTimeout(t)
  }, [state])
  return (
    <button
      type="button"
      className={BTN_SM}
      disabled={!text.trim()}
      aria-label={`Copy ${label}`}
      onClick={() => {
        void copyText(text.trim()).then((ok) =>
          setState(ok ? 'copied' : 'failed'),
        )
      }}
    >
      <span aria-live="polite">
        {state === 'copied'
          ? 'Copied'
          : state === 'failed'
            ? 'Copy failed'
            : idle}
      </span>
    </button>
  )
}

function KitEditor({ email }: { email: string }) {
  const client = useQueryClient()
  const stored = useQuery({
    queryKey: KEY,
    retry: false,
    queryFn: async () => {
      const r = await getKit()
      if (!r.ok) throw new Error(r.code)
      return r.data
    },
  })
  const details = useQuery({
    queryKey: [...KEY, 'details'],
    retry: false,
    queryFn: async () => {
      const r = await getDetails()
      return r.ok ? r.data : null
    },
  })
  const cvs = useQuery({
    queryKey: [...KEY, 'cvs'],
    retry: false,
    queryFn: async () => {
      const r = await listCvs()
      return r.ok ? r.data.items : []
    },
  })

  const [draft, setDraft] = useState<Kit | null>(null)
  useEffect(() => {
    if (stored.data && draft === null) setDraft(stored.data.kit)
  }, [stored.data, draft])

  const save = useMutation({
    mutationFn: async (kit: Kit) => {
      const r = await saveKit(kit)
      if (!r.ok) throw new Error(r.code)
      return r.data
    },
    onSuccess: (data) => {
      client.setQueryData(KEY, data)
      setDraft(data.kit)
    },
  })

  if (stored.isError) {
    return (
      <div className="mx-auto max-w-[820px]">
        <Problem
          title="The kit did not load"
          body="Check your connection and try again."
        >
          <button
            type="button"
            className={BTN}
            onClick={() => void stored.refetch()}
          >
            Try again
          </button>
        </Problem>
      </div>
    )
  }
  if (!draft || !stored.data) {
    return <div aria-busy="true" className="h-40 animate-pulse" />
  }

  const d = details.data
  const contact: KitContact = {
    email,
    phone: d?.phone ?? '',
    linkedinUrl: d?.linkedinUrl ?? '',
    githubUrl: d?.githubUrl ?? '',
    websiteUrl: d?.websiteUrl ?? '',
  }
  const cv = [...(cvs.data ?? [])]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .at(0)
  const changed = JSON.stringify(draft) !== JSON.stringify(stored.data.kit)
  const set = (key: KitKey, value: string) =>
    setDraft({ ...draft, [key]: value })
  const setExtra = (i: number, patch: Partial<Kit['extras'][number]>) =>
    setDraft({
      ...draft,
      extras: draft.extras.map((x, j) => (j === i ? { ...x, ...patch } : x)),
    })

  return (
    <form
      className="mx-auto flex w-full max-w-[820px] flex-col gap-5 pb-24"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate(draft)
      }}
    >
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight text-ink">
            Sign-up kit
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Your standard answers for AI training sign-up forms. Copy each one
            into the form. {filledFields(draft)} of {KIT_FIELDS.length} filled.
          </p>
        </div>
        <CopyButton
          text={kitText(draft, contact)}
          label="everything"
          idle="Copy all"
        />
      </header>

      <section aria-labelledby="kit-profile" className={CARD}>
        <h2
          id="kit-profile"
          className="font-display text-lg font-bold text-ink"
        >
          Contact, links and CV
        </h2>
        <p className="mt-1 text-sm text-muted">
          From your profile.{' '}
          <Link to="/profile" className="font-bold text-accent-soft-ink">
            Change them there
          </Link>
          .
        </p>
        <dl className="mt-3 divide-y divide-border">
          {(
            [
              ['Email', contact.email],
              ['Phone', contact.phone],
              ['LinkedIn', contact.linkedinUrl],
              ['GitHub', contact.githubUrl],
              ['Website', contact.websiteUrl],
            ] as const
          ).map(([label, value]) => (
            <div
              key={label}
              className="flex items-center justify-between gap-3 py-2"
            >
              <div className="min-w-0">
                <dt className="text-xs font-bold text-faint">{label}</dt>
                <dd className="truncate text-sm text-ink">
                  {value || <span className="text-faint">Not set</span>}
                </dd>
              </div>
              <CopyButton text={value} label={label} />
            </div>
          ))}
          <div className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <dt className="text-xs font-bold text-faint">CV</dt>
              <dd className="truncate text-sm text-ink">
                {cv ? (
                  cv.filename
                ) : (
                  <span className="text-faint">No CV uploaded</span>
                )}
              </dd>
            </div>
            {cv ? (
              <a href={`/api/cv/${cv.id}/download`} className={BTN_SM} download>
                Download
              </a>
            ) : (
              <Link to="/profile" className={BTN_SM}>
                Upload one
              </Link>
            )}
          </div>
        </dl>
      </section>

      <section aria-labelledby="kit-answers" className={CARD}>
        <h2
          id="kit-answers"
          className="font-display text-lg font-bold text-ink"
        >
          Your answers
        </h2>
        <div className="mt-3 flex flex-col gap-4">
          {KIT_FIELDS.map((f) => {
            const id = `kit-${f.key}`
            return (
              <div key={f.key} className="flex flex-col gap-1.5">
                <div className="flex items-end justify-between gap-3">
                  <label htmlFor={id} className="text-sm font-bold text-ink">
                    {f.label}
                    <span className="block text-xs font-normal text-faint">
                      {f.hint}
                    </span>
                  </label>
                  <CopyButton text={draft[f.key]} label={f.label} />
                </div>
                {f.rows === 1 ? (
                  <input
                    id={id}
                    className={`${FIELD} min-h-11`}
                    maxLength={f.max}
                    value={draft[f.key]}
                    onChange={(e) => set(f.key, e.target.value)}
                  />
                ) : (
                  <textarea
                    id={id}
                    className={FIELD}
                    rows={f.rows}
                    maxLength={f.max}
                    value={draft[f.key]}
                    onChange={(e) => set(f.key, e.target.value)}
                  />
                )}
              </div>
            )
          })}
        </div>
      </section>

      <section aria-labelledby="kit-extras" className={CARD}>
        <h2 id="kit-extras" className="font-display text-lg font-bold text-ink">
          Other questions
        </h2>
        <p className="mt-1 text-sm text-muted">
          Questions platforms keep asking, such as "Why do you want to train
          AI?". Save the answer once and reuse it.
        </p>
        <ul className="mt-3 flex flex-col gap-4">
          {draft.extras.map((x, i) => (
            <li
              key={i}
              className="flex flex-col gap-2 rounded-xl border border-border p-3"
            >
              <input
                aria-label={`Question ${i + 1}`}
                placeholder="The question"
                className={`${FIELD} min-h-11 font-bold`}
                maxLength={EXTRA_QUESTION_MAX}
                value={x.question}
                onChange={(e) => setExtra(i, { question: e.target.value })}
              />
              <textarea
                aria-label={`Answer ${i + 1}`}
                placeholder="Your answer"
                className={FIELD}
                rows={3}
                maxLength={EXTRA_ANSWER_MAX}
                value={x.answer}
                onChange={(e) => setExtra(i, { answer: e.target.value })}
              />
              <div className="flex gap-2">
                <CopyButton text={x.answer} label={`answer ${i + 1}`} />
                <button
                  type="button"
                  className={BTN_SM}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      extras: draft.extras.filter((_, j) => j !== i),
                    })
                  }
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className={`${BTN} mt-3`}
          disabled={draft.extras.length >= MAX_EXTRAS}
          onClick={() =>
            setDraft({
              ...draft,
              extras: [...draft.extras, { question: '', answer: '' }],
            })
          }
        >
          Add a question
        </button>
      </section>

      <div className="sticky bottom-0 -mx-1 max-md:bottom-[69px] flex flex-wrap items-center justify-end gap-3 border-t border-border bg-bg px-1 py-3">
        <span aria-live="polite" className="text-sm text-muted">
          {save.isError
            ? 'That did not save. Try again.'
            : changed
              ? 'Not saved yet'
              : stored.data.updatedAt
                ? 'Saved'
                : ''}
        </span>
        <button
          type="submit"
          className={BTN_PRIMARY}
          disabled={!changed || save.isPending}
        >
          {save.isPending ? 'Saving' : 'Save the kit'}
        </button>
      </div>
    </form>
  )
}
