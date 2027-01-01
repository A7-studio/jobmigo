import { useRef, useState } from 'react'
import type { Ref } from 'react'
import { Link } from '@tanstack/react-router'
import { Ask, BIG, BIG_PLAIN, Quiet } from '#/components/discovery/ask'
import { MAX_WORDS, MIN_WORDS } from '#/lib/first-visit'

const ACCEPT =
  '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'

/** A big button that opens the file picker. A file can also be dropped on the page. */
export function ChooseFile({
  label,
  busy,
  disabled,
  plain = false,
  onFile,
}: {
  label: string
  busy: boolean
  disabled: boolean
  plain?: boolean
  onFile: (file: File) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose your CV file"
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onFile(file)
        }}
      />
      <button
        type="button"
        className={plain ? BIG_PLAIN : BIG}
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        {busy ? 'Adding your CV…' : label}
      </button>
    </>
  )
}

/** What happens to the CV, said before it is given. */
export function Private() {
  return (
    <p className="text-sm text-muted">
      Only you can see it, and you can delete it any time. We send its words to
      an AI service to read them.{' '}
      <Link to="/privacy" className="font-bold underline">
        Privacy
      </Link>
    </p>
  )
}

export function AddCv({
  heading,
  busy,
  onFile,
  onNone,
}: {
  heading: Ref<HTMLHeadingElement>
  busy: boolean
  onFile: (file: File) => void
  onNone: () => void
}) {
  const [over, setOver] = useState(false)
  return (
    <div
      className={`rounded-2xl ${over ? 'bg-accent-wash outline-2 outline-offset-8 outline-accent outline-dashed' : ''}`}
      onDragOver={(event) => {
        event.preventDefault()
        if (!busy) setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        const file = event.dataTransfer.files.item(0)
        if (file && !busy) onFile(file)
      }}
    >
      <Ask about="1 of 3" question="Add your CV" heading={heading}>
        <p className="text-ink">
          We read it, find jobs that fit, and write a CV for each one.
        </p>
        <ChooseFile
          label="Choose my CV"
          busy={busy}
          disabled={busy}
          onFile={onFile}
        />
        <p className="text-center text-sm text-muted">
          A PDF or Word file, up to 5 MB
        </p>
        <Quiet disabled={busy} onClick={onNone}>
          I do not have one
        </Quiet>
        <Private />
      </Ask>
    </div>
  )
}

/** For someone without a CV: a few words are enough to start. */
export function NoCv({
  heading,
  busy,
  onWrite,
  onBack,
}: {
  heading: Ref<HTMLHeadingElement>
  busy: boolean
  onWrite: (text: string) => void
  onBack: () => void
}) {
  const [text, setText] = useState('')
  return (
    <Ask about="1 of 3" question="What was your last job?" heading={heading}>
      <p className="text-ink">
        Say it in your own words. We make your CV from it, and add nothing you
        did not say.
      </p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          onWrite(text.trim())
        }}
      >
        <textarea
          rows={5}
          className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-base text-ink"
          aria-label="Your last job"
          placeholder="For example: accountant at a food company for 6 years. I did payroll for 40 people."
          maxLength={MAX_WORDS}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <p className="text-sm text-muted">
          Other jobs, your school and what you are good at also help.
        </p>
        <button
          type="submit"
          className={BIG}
          disabled={busy || text.trim().length < MIN_WORDS}
        >
          {busy ? 'Making your CV…' : 'Next'}
        </button>
      </form>
      <Quiet disabled={busy} onClick={onBack}>
        I have a CV
      </Quiet>
      <Private />
    </Ask>
  )
}
