import { useEffect, useRef, useState } from 'react'
import { Icon } from '#/components/ui/icons'
import {
  BTN_GHOST,
  BTN_PRIMARY,
  BTN_PRIMARY_SM,
  Problem,
} from '#/components/cv/parts'
import { addJob, fetchJobPage } from '#/lib/jobs-api'
import type { JobFull } from '#/lib/jobs-api'
import {
  LIMITS,
  PASTE_INSTEAD,
  checkAdd,
  jobsCopy,
  readableLink,
  sourceHost,
  splitTitle,
} from '#/lib/jobs-view'
import type { AddField, AddForm } from '#/lib/jobs-view'
import { OPPORTUNITY_KINDS, kindLabel } from '#/lib/opportunity'
import type { OpportunityKind } from '#/lib/opportunity'
import { showPlanGate } from '#/lib/plan-gate'

const FIELD =
  'w-full rounded-xl border border-border-strong bg-surface px-3 text-sm font-normal text-ink'
const LABEL = 'flex flex-col gap-1.5 text-[13px] font-bold text-muted'
const HINT = 'text-xs font-normal text-faint'

type Step = 'link' | 'form'
type Failure = { code: string }

const EMPTY: AddForm = { company: '', title: '', location: '', text: '' }

/** Add a job: read a link (when the site allows it) or paste the text, then confirm and save. */
export function AddJob({
  onSaved,
  onClose,
  onUnauthorized,
  embedded = false,
}: {
  onSaved: (job: JobFull) => void
  onClose: () => void
  onUnauthorized: () => void
  /** Shown inside a card that has its own heading: no frame and no title of its own. */
  embedded?: boolean
}) {
  const [step, setStep] = useState<Step>('link')
  const [link, setLink] = useState('')
  const [linkError, setLinkError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [form, setForm] = useState<AddForm>(EMPTY)
  const [kind, setKind] = useState<OpportunityKind>('job')
  const [errors, setErrors] = useState<Partial<Record<AddField, string>>>({})
  const [pageNote, setPageNote] = useState<string | null>(null)
  const [finalUrl, setFinalUrl] = useState<string | null>(null)
  // The text came from a page we read, so it can stay out of the way until asked for.
  const [fromLink, setFromLink] = useState(false)
  const linkInput = useRef<HTMLInputElement>(null)
  const firstField = useRef<HTMLInputElement>(null)

  const first = useRef(true)
  useEffect(() => {
    // Inside a page that is not about adding a job, opening the page must not move focus.
    const opening = first.current
    first.current = false
    if (opening && embedded) return
    if (step === 'link') linkInput.current?.focus()
    else firstField.current?.focus()
  }, [step, embedded])

  const set = (key: keyof AddForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  async function read() {
    const value = link.trim()
    if (!readableLink(value)) {
      setLinkError('Use a full web address that starts with http or https.')
      linkInput.current?.focus()
      return
    }
    setLinkError(null)
    setFailure(null)
    setReading(true)
    const result = await fetchJobPage(value)
    setReading(false)
    if (!result.ok) {
      if (result.code === 'unauthorized') return onUnauthorized()
      showPlanGate(result.code)
      setFailure({ code: result.code })
      return
    }
    const split = splitTitle(result.data.title)
    setForm({
      ...EMPTY,
      title: split.title,
      company: split.company,
      text: result.data.text,
    })
    setFromLink(true)
    setFinalUrl(result.data.finalUrl)
    setPageNote(
      result.data.truncated
        ? 'The page was long, so we kept the first part. Check it has what you need.'
        : null,
    )
    setErrors({})
    setStep('form')
  }

  function pasteInstead() {
    setFailure(null)
    setFinalUrl(readableLink(link.trim()) ? link.trim() : null)
    setPageNote(null)
    setFromLink(false)
    setForm(EMPTY)
    setErrors({})
    setStep('form')
  }

  async function save() {
    const checked = checkAdd(form, finalUrl, kind)
    if (!checked.ok) {
      setErrors(checked.errors)
      setFailure(null)
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>('#add-job-form [aria-invalid="true"]')
          ?.focus(),
      )
      return
    }
    setSaving(true)
    setFailure(null)
    const result = await addJob(checked.body)
    setSaving(false)
    if (!result.ok) {
      if (result.code === 'unauthorized') return onUnauthorized()
      showPlanGate(result.code)
      setFailure({ code: result.code })
      return
    }
    onSaved(result.data)
  }

  const busy = reading || saving
  // Inside a card on Today the buttons are smaller; on the Jobs page they keep their size.
  const primary = embedded ? BTN_PRIMARY_SM : BTN_PRIMARY

  return (
    <section
      aria-labelledby={embedded ? undefined : 'add-job-title'}
      aria-label={embedded ? 'Add a job' : undefined}
      className={
        embedded
          ? 'flex flex-col gap-4'
          : 'flex flex-col gap-4 rounded-[20px] border border-border bg-surface p-5'
      }
    >
      {embedded ? null : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="add-job-title"
            className="font-display text-[17px] font-bold text-ink"
          >
            Add a job
          </h2>
          <button
            type="button"
            className={BTN_GHOST}
            onClick={onClose}
            disabled={busy}
          >
            Close
          </button>
        </div>
      )}

      {step === 'link' && (
        <form
          noValidate
          aria-label="Read a job link"
          onSubmit={(event) => {
            event.preventDefault()
            void read()
          }}
          className="flex flex-col gap-3"
        >
          <label className={LABEL}>
            Link to the job posting
            <span className="relative">
              <input
                ref={linkInput}
                type="url"
                inputMode="url"
                value={link}
                placeholder="https://"
                aria-invalid={linkError ? true : undefined}
                aria-describedby={`link-hint${linkError ? ' link-err' : ''}`}
                onChange={(event) => {
                  setLink(event.target.value)
                  setLinkError(null)
                }}
                className={`${FIELD} min-h-11 w-full ${embedded ? 'pr-14' : ''}`}
              />
              {embedded ? (
                <button
                  type="submit"
                  disabled={busy}
                  aria-label={reading ? 'Reading the page' : 'Read the page'}
                  className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-accent-strong text-on-fill hover:bg-accent-strong-hover disabled:opacity-60"
                >
                  <Icon name="arrow-right" size={18} />
                </button>
              ) : null}
            </span>
            <span id="link-hint" className={HINT}>
              We read the public page only when the site allows it. Otherwise
              you can paste the text.
            </span>
            {linkError && (
              <span id="link-err" className="text-xs font-bold text-bad-ink">
                {linkError}
              </span>
            )}
          </label>
          {reading && (
            <p role="status" className="text-sm font-bold text-muted">
              Reading the page…
            </p>
          )}
          {failure && (
            <Problem
              title={jobsCopy(failure.code).title}
              body={jobsCopy(failure.code).body}
            >
              {PASTE_INSTEAD.has(failure.code) && (
                <button
                  type="button"
                  className={primary}
                  onClick={pasteInstead}
                >
                  Paste the text instead
                </button>
              )}
            </Problem>
          )}
          <div className="flex flex-wrap gap-2.5">
            {embedded ? null : (
              <button type="submit" className={primary} disabled={busy}>
                {reading ? 'Reading…' : 'Read the page'}
              </button>
            )}
            <button
              type="button"
              className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-accent-soft-ink underline"
              disabled={busy}
              onClick={pasteInstead}
            >
              Paste the text instead
            </button>
          </div>
        </form>
      )}

      {step === 'form' && (
        <form
          id="add-job-form"
          noValidate
          aria-label="Job details"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
          className="flex flex-col gap-3.5"
        >
          {finalUrl && (
            <p className="break-words text-[13px] text-faint">
              From {sourceHost(finalUrl) ?? 'the link you gave'}
            </p>
          )}
          {pageNote && (
            <p className="text-[13px] font-bold text-body">{pageNote}</p>
          )}
          <details className="text-sm text-muted">
            <summary className="min-h-8 cursor-pointer font-semibold">
              {kind === 'job'
                ? 'Freelance gig or AI training role? Change'
                : `This is a ${kindLabel(kind).toLowerCase()}. Change`}
            </summary>
            <fieldset className="mt-2 flex flex-col gap-1.5">
              <legend className="text-[13px] font-bold text-muted">
                What kind of work is it?
              </legend>
              <div className="flex flex-wrap gap-x-5">
                {OPPORTUNITY_KINDS.map((option) => (
                  <label
                    key={option}
                    className="inline-flex min-h-11 items-center gap-2 text-sm text-ink"
                  >
                    <input
                      type="radio"
                      name="opportunity-kind"
                      value={option}
                      checked={kind === option}
                      onChange={() => setKind(option)}
                    />
                    {kindLabel(option)}
                  </label>
                ))}
              </div>
            </fieldset>
          </details>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className={LABEL}>
              Company
              <input
                ref={firstField}
                type="text"
                value={form.company}
                aria-invalid={errors.company ? true : undefined}
                aria-describedby={errors.company ? 'company-err' : undefined}
                onChange={(event) => set('company', event.target.value)}
                className={`${FIELD} min-h-11`}
              />
              {errors.company && (
                <span
                  id="company-err"
                  className="text-xs font-bold text-bad-ink"
                >
                  {errors.company}
                </span>
              )}
            </label>
            <label className={LABEL}>
              Job title
              <input
                type="text"
                value={form.title}
                aria-invalid={errors.title ? true : undefined}
                aria-describedby={errors.title ? 'title-err' : undefined}
                onChange={(event) => set('title', event.target.value)}
                className={`${FIELD} min-h-11`}
              />
              {errors.title && (
                <span id="title-err" className="text-xs font-bold text-bad-ink">
                  {errors.title}
                </span>
              )}
            </label>
          </div>
          {fromLink && !errors.text && !errors.location ? (
            <details className="text-sm text-muted">
              <summary className="min-h-8 cursor-pointer font-semibold">
                Check what we read
              </summary>
              <div className="mt-2 flex flex-col gap-3.5">
                <label className={LABEL}>
                  Where is the job? (optional)
                  <input
                    type="text"
                    value={form.location}
                    aria-invalid={errors.location ? true : undefined}
                    aria-describedby={
                      errors.location ? 'location-err' : undefined
                    }
                    onChange={(event) => set('location', event.target.value)}
                    className={`${FIELD} min-h-11`}
                  />
                  {errors.location && (
                    <span
                      id="location-err"
                      className="text-xs font-bold text-bad-ink"
                    >
                      {errors.location}
                    </span>
                  )}
                </label>
                <label className={LABEL}>
                  Posting text
                  <textarea
                    rows={10}
                    value={form.text}
                    aria-invalid={errors.text ? true : undefined}
                    aria-describedby={`text-hint${errors.text ? ' text-err' : ''}`}
                    onChange={(event) => set('text', event.target.value)}
                    className={`${FIELD} py-2.5`}
                  />
                  <span id="text-hint" className={HINT}>
                    Plain text or a saved page, up to{' '}
                    {LIMITS.textMax.toLocaleString('en-US')} characters. Hidden
                    parts are removed when we save it.
                  </span>
                  {errors.text && (
                    <span
                      id="text-err"
                      className="text-xs font-bold text-bad-ink"
                    >
                      {errors.text}
                    </span>
                  )}
                </label>
              </div>
            </details>
          ) : (
            <>
              <label className={LABEL}>
                Where is the job? (optional)
                <input
                  type="text"
                  value={form.location}
                  aria-invalid={errors.location ? true : undefined}
                  aria-describedby={
                    errors.location ? 'location-err' : undefined
                  }
                  onChange={(event) => set('location', event.target.value)}
                  className={`${FIELD} min-h-11`}
                />
                {errors.location && (
                  <span
                    id="location-err"
                    className="text-xs font-bold text-bad-ink"
                  >
                    {errors.location}
                  </span>
                )}
              </label>
              <label className={LABEL}>
                Posting text
                <textarea
                  rows={10}
                  value={form.text}
                  aria-invalid={errors.text ? true : undefined}
                  aria-describedby={`text-hint${errors.text ? ' text-err' : ''}`}
                  onChange={(event) => set('text', event.target.value)}
                  className={`${FIELD} py-2.5`}
                />
                <span id="text-hint" className={HINT}>
                  Plain text or a saved page, up to{' '}
                  {LIMITS.textMax.toLocaleString('en-US')} characters. Hidden
                  parts are removed when we save it.
                </span>
                {errors.text && (
                  <span
                    id="text-err"
                    className="text-xs font-bold text-bad-ink"
                  >
                    {errors.text}
                  </span>
                )}
              </label>
            </>
          )}
          {errors.url && (
            <p className="text-xs font-bold text-bad-ink" role="alert">
              {errors.url}
            </p>
          )}
          {failure && (
            <Problem
              title={jobsCopy(failure.code).title}
              body={jobsCopy(failure.code).body}
            />
          )}
          <div className="flex flex-wrap gap-2.5">
            <button type="submit" className={primary} disabled={busy}>
              {saving ? 'Saving…' : 'Save and get this ready'}
            </button>
            <button
              type="button"
              className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-accent-soft-ink underline"
              disabled={busy}
              onClick={() => {
                setFailure(null)
                setStep('link')
              }}
            >
              Back
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
