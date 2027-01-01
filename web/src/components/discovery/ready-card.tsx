import { useEffect, useRef, useState } from 'react'
import type { Ref } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import { AnswerSheet, useDetails } from '#/components/jobs/answer-sheet'
import { CvPeek, CvViewer } from '#/components/jobs/cv-viewer'
import { GONE_WORDS, POST_ASK, POST_GONE } from '#/components/jobs/post-check'
import { questionsFor } from '#/lib/answers'
import type { Question } from '#/lib/answers'
import { thinCv } from '#/lib/export-contact'
import { SAVE_PROBLEM, putDetails } from '#/lib/extension-api'
import { editKit, getJobEvaluations, getKits } from '#/lib/jobs-api'
import type { Job, KitEdit, KitVersion } from '#/lib/jobs-api'
import { blockLimit, docLabel, kitCopy } from '#/lib/kit-view'
import { jobsOn, lensItems, numbersIn } from '#/lib/lens'
import { applyFiles, useApply } from '#/lib/use-apply'
import { useKept, value } from '#/lib/use-today'
import { Ask, BIG, BIG_PLAIN, OneLine, Quiet, YesNo } from './ask'

type Heading = Ref<HTMLHeadingElement> | undefined
const FORM_ANSWERS = 'form-answers'

export function useFiles(jobId: string, trackId: string | null) {
  const kits = useQuery({
    queryKey: ['kits', jobId, trackId],
    queryFn: () => value(getKits(jobId, trackId ?? undefined)),
    retry: false,
  })
  return { kits, files: applyFiles(kits.data ?? []) }
}

/** Save one change to a document and keep every view of it up to date. */
function useEdit(jobId: string, trackId: string) {
  const client = useQueryClient()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save(doc: KitVersion, change: KitEdit): Promise<boolean> {
    setSaving(true)
    setError(null)
    const result = await editKit(jobId, doc.id, change)
    setSaving(false)
    if (!result.ok) {
      setError(kitCopy(result.code).body)
      return false
    }
    client.setQueryData<KitVersion[]>(['kits', jobId, trackId], (old) => [
      ...(old ?? []).filter((v) => v.id !== result.data.id),
      result.data,
    ])
    void client.invalidateQueries({ queryKey: ['preparations'] })
    // A line added to the CV is also saved to the profile.
    if (change.action === 'add')
      void client.invalidateQueries({ queryKey: ['profile'] })
    return true
  }
  return { saving, error, save }
}

/**
 * A finished CV and letter: one thing they ask for, the CV, then apply. A job whose post is
 * gone stops here, before any question is asked for nothing.
 */
export function ReadyCard({
  job,
  trackId,
  heading,
  onLater,
  onRemove,
}: {
  job: Job
  trackId: string
  heading: Heading
  onLater: (() => void) | null
  onRemove: () => void
}) {
  const { kits, files } = useFiles(job.id, trackId)
  const { who, busy, problem, post, opening, opened, apply } = useApply(job)
  const { kept, setAsked } = useKept()
  const edit = useEdit(job.id, trackId)
  const details = useDetails()
  const fit = useQuery({
    queryKey: ['fit-evaluations', job.id],
    queryFn: () => value(getJobEvaluations(job.id)),
    retry: false,
  })
  const [asking, setAsking] = useState<Question[]>([])
  const [sheet, setSheet] = useState<'read' | 'fix' | null>(null)

  if (kits.isPending || fit.isPending) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading your CV"
        className="h-96 animate-pulse rounded-2xl bg-surface-sunken"
      />
    )
  }
  const cv = files.find((f) => f.docType === 'cv') ?? files.at(0)
  if (kits.isError || !cv) {
    return (
      <Ask
        job={job}
        question="We could not show this CV here"
        heading={heading}
      >
        <Link to="/jobs/$jobId" params={{ jobId: job.id }} className={BIG}>
          Open the job
        </Link>
        {onLater ? <Quiet onClick={onLater}>Not now</Quiet> : null}
      </Ask>
    )
  }

  if (post.state === 'gone') {
    return (
      <Ask job={job} question={POST_GONE} heading={heading}>
        <p className="text-ink">{GONE_WORDS}</p>
        <button type="button" className={BIG} onClick={onRemove}>
          Remove this job
        </button>
        <Quiet onClick={() => void post.checkAgain()}>Check again</Quiet>
      </Ask>
    )
  }
  if (opening) {
    return (
      <Ask job={job} question={POST_ASK} heading={heading}>
        <p className="text-ink">
          We opened it in a new tab. If the job is there, we give you the CV.
        </p>
        <YesNo
          busy={busy}
          onYes={() => void opened(true, files)}
          onNo={() => void opened(false, files)}
        />
      </Ask>
    )
  }

  const evaluation = fit.data?.find((e) => e.trackId === trackId)
  const gap =
    evaluation && !kept?.asked.includes(job.id) && jobsOn(cv.content).length > 0
      ? lensItems(evaluation.requirements, cv.content).find(
          (i) => i.important && i.status === 'missing',
        )
      : undefined
  if (gap) {
    return (
      <GapCard
        job={job}
        heading={heading}
        need={gap.need}
        cv={cv}
        busy={edit.saving}
        problem={edit.error}
        onAdd={async (path, text) => {
          if (await edit.save(cv, { path, action: 'add', text }))
            setAsked(job.id)
        }}
        onNo={() => setAsked(job.id)}
      />
    )
  }

  const question = asking.at(0)
  if (question) {
    return (
      <FormQuestion
        key={question.key}
        question={question}
        heading={heading}
        onDone={async (save) => {
          const last = asking.length === 1
          if (!last || question.key === 'phone') {
            if (!(await save())) return false
          }
          if (last) {
            setAsked(FORM_ANSWERS)
            // Started in the press itself, or the browser blocks the new tab.
            const applying = apply(files)
            if (question.key !== 'phone') await save()
            await applying
          }
          setAsking(asking.slice(1))
          return true
        }}
      />
    )
  }

  const broken = files.filter((f) => f.factCheck.flagged > 0)
  const taken = files.reduce(
    (n, f) => n + (f.factCheck.takenOut?.length ?? 0),
    0,
  )
  const thin = thinCv(cv.content).at(0)

  function start() {
    const missing =
      details.data && !kept?.asked.includes(FORM_ANSWERS)
        ? questionsFor(details.data)
        : []
    if (missing.length > 0) setAsking(missing)
    else void apply(files)
  }

  return (
    <>
      <Ask
        job={job}
        question={
          broken.length > 0 ? 'One line needs you first' : 'Is this CV right?'
        }
        heading={heading}
      >
        <CvPeek
          jobId={job.id}
          version={broken.at(0) ?? cv}
          onOpen={() => setSheet('read')}
        />
        {broken.length === 0 && taken > 0 ? (
          <p className="text-sm text-muted">
            We took out {taken === 1 ? 'one claim' : `${taken} claims`} we could
            not back up. Tap the CV to see {taken === 1 ? 'it' : 'them'}.
          </p>
        ) : null}
        {thin ? <p className="text-sm text-warn-ink">{thin}</p> : null}
        {problem ? (
          <p role="alert" className="text-sm font-bold text-bad-ink">
            {problem}
          </p>
        ) : null}
        {broken.length > 0 ? (
          <button type="button" className={BIG} onClick={() => setSheet('fix')}>
            Fix the line
          </button>
        ) : (
          <button
            type="button"
            className={BIG}
            disabled={busy || who.name === '' || post.state === 'checking'}
            onClick={start}
          >
            {busy
              ? 'Getting your files…'
              : post.state === 'checking'
                ? 'Checking the job post…'
                : 'Yes, apply'}
          </button>
        )}
        {onLater ? <Quiet onClick={onLater}>Not now</Quiet> : null}
      </Ask>
      {sheet ? (
        <DocSheet
          job={job}
          trackId={trackId}
          files={files}
          first={sheet === 'fix' ? broken.at(0) : cv}
          fixNow={sheet === 'fix'}
          edit={edit}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </>
  )
}

/** The CV that was written for a job, to open and read, once its question is answered. */
export function KeptCv({ job, files }: { job: Job; files: KitVersion[] }) {
  const cv = files.find((f) => f.docType === 'cv') ?? files.at(0)
  const edit = useEdit(job.id, cv?.trackId ?? '')
  const [open, setOpen] = useState(false)
  if (!cv) return null
  return (
    <>
      <CvPeek small jobId={job.id} version={cv} onOpen={() => setOpen(true)} />
      {open ? (
        <DocSheet
          job={job}
          trackId={cv.trackId}
          files={files}
          first={cv}
          fixNow={false}
          edit={edit}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  )
}

/** The CV and letter in full, to read and change. */
function DocSheet({
  job,
  trackId,
  files,
  first,
  fixNow,
  edit,
  onClose,
}: {
  job: Job
  trackId: string
  files: KitVersion[]
  first: KitVersion | undefined
  fixNow: boolean
  edit: ReturnType<typeof useEdit>
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [doc, setDoc] = useState(first?.docType)
  const shown = files.find((f) => f.docType === doc) ?? files.at(0)
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])
  if (!shown) return null
  const entries = shown.content.docType === 'cv' ? shown.content.entries : []
  return (
    <dialog
      ref={dialog}
      aria-label="Your documents"
      onClose={onClose}
      className="m-auto h-dvh max-h-none w-full max-w-4xl bg-bg text-ink backdrop:bg-black/50"
    >
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-bg px-4 py-3">
        {files.map((f) => (
          <button
            key={f.docType}
            type="button"
            aria-pressed={f.docType === shown.docType}
            className={`${BTN} ${f.docType === shown.docType ? 'border-ink bg-surface-muted' : ''}`}
            onClick={() => setDoc(f.docType)}
          >
            {docLabel(f.docType)}
          </button>
        ))}
        <button
          type="button"
          className={`${BTN_PRIMARY} ml-auto`}
          onClick={() => dialog.current?.close()}
        >
          Done
        </button>
      </div>
      <div className="flex flex-col gap-4 p-4">
        {(shown.factCheck.takenOut ?? []).map((claim) => {
          const at = entries.findIndex((e) => e.source.id === claim.entryId)
          return (
            <div
              key={claim.text}
              className="rounded-xl bg-surface-sunken p-4 text-sm"
            >
              <p>
                <strong>Taken out:</strong> “{claim.text}”
              </p>
              <p className="mt-1 text-muted">
                Nothing in your profile backs it up.
                {at >= 0
                  ? ' If it is true, put it back and we save it to your profile.'
                  : ' If it is true, add it to your profile first.'}
              </p>
              {at >= 0 ? (
                <button
                  type="button"
                  disabled={edit.saving}
                  className="min-h-11 font-bold text-accent-soft-ink underline"
                  onClick={() =>
                    void edit.save(shown, {
                      path: `entries.${at + 1}`,
                      action: 'add',
                      text: claim.text,
                    })
                  }
                >
                  It is true, put it back
                </button>
              ) : null}
            </div>
          )
        })}
        <CvViewer
          key={shown.docType}
          plain
          fixNow={fixNow && shown.docType === first?.docType}
          jobId={job.id}
          trackId={trackId}
          version={shown}
          documents={files}
          editable
          saving={edit.saving}
          saveError={edit.error}
          onSave={(change) => edit.save(shown, change)}
        />
        <Link
          to="/jobs/$jobId"
          params={{ jobId: job.id }}
          className="min-h-11 self-start text-sm font-bold text-accent-soft-ink underline"
        >
          Everything about this job
        </Link>
      </div>
    </dialog>
  )
}

/** One thing the job asks for that the profile does not show. Asked once per job. */
function GapCard({
  job,
  heading,
  need,
  cv,
  busy,
  problem,
  onAdd,
  onNo,
}: {
  job: Job
  heading: Heading
  need: string
  cv: KitVersion
  busy: boolean
  problem: string | null
  onAdd: (path: string, text: string) => Promise<void>
  onNo: () => void
}) {
  const places = jobsOn(cv.content)
  const [place, setPlace] = useState(places[0].path)
  const [checked, setChecked] = useState<string | null>(null)
  return (
    <Ask job={job} question="Have you done this?" heading={heading}>
      <p className="text-ink">
        They ask for <strong>{need}</strong>. If you have done it, say it in one
        line and it goes on your CV. If not, we leave it out.
      </p>
      {places.length > 1 ? (
        <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
          Where?
          <select
            className="min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base font-normal"
            value={place}
            onChange={(event) => setPlace(event.target.value)}
          >
            {places.map((p) => (
              <option key={p.path} value={p.path}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <OneLine
        label="What you did"
        hint="What you did, in your own words"
        button={checked ? 'Yes, it is true' : 'Add it'}
        busy={busy}
        max={blockLimit('entries')}
        problem={
          checked ? `You wrote ${checked}. Press again if it is true.` : problem
        }
        onSave={(text) => {
          // A new number becomes a fact about the person: ask once that it is true.
          const numbers = numbersIn(text).join(', ')
          if (numbers && numbers !== checked) setChecked(numbers)
          else void onAdd(place, text)
        }}
      />
      <Quiet onClick={onNo} disabled={busy}>
        No, I have not
      </Quiet>
    </Ask>
  )
}

/** An answer forms ask for that a CV does not hold. Asked before the first application. */
function FormQuestion({
  question,
  heading,
  onDone,
}: {
  question: Question
  heading: Heading
  onDone: (save: () => Promise<boolean>) => Promise<boolean>
}) {
  const client = useQueryClient()
  const details = useDetails()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function answer(text: string | null) {
    setBusy(true)
    setFailed(false)
    const ok = await onDone(async () => {
      if (text === null || !details.data) return true
      const result = await putDetails({ ...details.data, [question.key]: text })
      if (!result.ok) return false
      client.setQueryData(['application-details'], result.data)
      return true
    })
    if (ok) return
    setBusy(false)
    setFailed(true)
  }

  return (
    <Ask
      about="Forms often ask this. We ask you once and keep it."
      question={question.title}
      heading={heading}
    >
      {question.quick.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {question.quick.map((text) => (
            <button
              key={text}
              type="button"
              className={BTN}
              disabled={busy}
              onClick={() => void answer(text)}
            >
              {text}
            </button>
          ))}
        </div>
      ) : null}
      <OneLine
        label={question.title}
        hint={question.hint}
        button="Next"
        busy={busy}
        problem={failed ? SAVE_PROBLEM : null}
        onSave={(text) => void answer(text)}
      />
      <Quiet disabled={busy} onClick={() => void answer(null)}>
        Skip
      </Quiet>
    </Ask>
  )
}

/** The posting was opened: their answers to copy, and whether it was sent. */
export function SentCard({
  job,
  heading,
  onSent,
}: {
  job: Job
  heading: Heading
  onSent: () => void
}) {
  const { files } = useFiles(job.id, null)
  const { posting, busy, problem, sent, notYet } = useApply(job)
  return (
    <Ask job={job} question="Did you send it?" heading={heading}>
      <p className="text-ink">
        Your CV and letter are in your downloads.{' '}
        {posting ? (
          <a
            href={posting}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-accent-soft-ink underline"
          >
            Open the posting again
          </a>
        ) : null}
      </p>
      <AnswerSheet documents={files} />
      {problem ? (
        <p role="alert" className="text-sm font-bold text-bad-ink">
          {problem}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          className={BIG}
          disabled={busy}
          onClick={() => void sent().then((ok) => ok && onSent())}
        >
          Yes
        </button>
        <button
          type="button"
          className={BIG_PLAIN}
          disabled={busy}
          onClick={notYet}
        >
          Not yet
        </button>
      </div>
    </Ask>
  )
}
