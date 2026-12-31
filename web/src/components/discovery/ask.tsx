import { createContext, useContext, useState } from 'react'
import type { ReactNode, Ref } from 'react'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'

export const BIG = `${BTN_PRIMARY} min-h-14 w-full text-base`
export const BIG_PLAIN = `${BTN} min-h-14 w-full text-base`
const FIELD =
  'min-h-13 w-full rounded-xl border border-border bg-surface px-4 text-base text-ink'

/** Set under a job's own name (My jobs), where the question need not repeat it. */
export const UnderJob = createContext(false)

/** One screen, one question: what it is about, the question, and the answers. */
export function Ask({
  job,
  about,
  question,
  heading,
  children,
}: {
  job?: { title: string; company: string }
  about?: ReactNode
  question: string
  heading?: Ref<HTMLHeadingElement>
  children: ReactNode
}) {
  const under = useContext(UnderJob)
  const line = job && !under ? <JobLine job={job} /> : about
  return (
    <section aria-label={question} className="flex flex-col gap-4">
      <div>
        {line ? <p className="break-words text-sm text-muted">{line}</p> : null}
        <h2
          ref={heading}
          tabIndex={-1}
          className={`break-words font-display leading-tight font-bold text-ink outline-none ${under ? 'text-[22px]' : 'mt-1 text-[28px]'}`}
        >
          {question}
        </h2>
      </div>
      {children}
    </section>
  )
}

const JobLine = ({ job }: { job: { title: string; company: string } }) => (
  <>
    <strong className="text-ink">{job.title}</strong> · {job.company}
  </>
)

/** The way out of a question, quieter than its answers. */
export function Quiet({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="min-h-11 self-center px-3 text-sm font-bold text-muted underline"
    >
      {children}
    </button>
  )
}

/** A question answered in the person's own words. */
export function OneLine({
  label,
  hint,
  button,
  busy,
  problem,
  max = 200,
  onSave,
}: {
  label: string
  hint: string
  button: string
  busy: boolean
  problem: string | null
  max?: number
  onSave: (text: string) => void
}) {
  const [text, setText] = useState('')
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (text.trim()) onSave(text.trim())
      }}
    >
      <input
        className={FIELD}
        aria-label={label}
        placeholder={hint}
        maxLength={max}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {problem ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          {problem}
        </p>
      ) : null}
      <button
        type="submit"
        className={BIG}
        disabled={busy || text.trim() === ''}
      >
        {busy ? 'Saving…' : button}
      </button>
    </form>
  )
}

/** What was just saved, with a way to take it back. */
export function Said({
  notice,
  onUndo,
  busy,
}: {
  notice: string
  onUndo: (() => void) | null
  busy: boolean
}) {
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 rounded-xl bg-good-bg px-4 text-sm font-bold text-good-ink empty:hidden"
    >
      {notice ? <span className="py-3">{notice}</span> : null}
      {onUndo ? (
        <button
          type="button"
          disabled={busy}
          className="min-h-11 underline"
          onClick={onUndo}
        >
          Undo
        </button>
      ) : null}
    </div>
  )
}

export function YesNo({
  busy,
  onYes,
  onNo,
}: {
  busy: boolean
  onYes: () => void
  onNo: (() => void) | null
}) {
  return (
    <div className={`grid gap-3 ${onNo ? 'grid-cols-2' : ''}`}>
      <button type="button" className={BIG} disabled={busy} onClick={onYes}>
        Yes
      </button>
      {onNo ? (
        <button
          type="button"
          className={BIG_PLAIN}
          disabled={busy}
          onClick={onNo}
        >
          No
        </button>
      ) : null}
    </div>
  )
}
