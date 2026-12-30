import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import { useCelebrations } from '#/lib/celebrations'
import {
  contactLine,
  remember,
  remembered,
  WHO_CHANGED,
} from '#/lib/export-contact'
import type { Remembered } from '#/lib/export-contact'
import { getDetails } from '#/lib/extension-api'
import {
  appliedCount,
  exportKit,
  getJobEvaluations,
  previewKit,
  trackJob,
} from '#/lib/jobs-api'
import type {
  JobFull,
  KitEdit,
  KitPreview,
  KitVersion,
  LineBox,
} from '#/lib/jobs-api'
import { safeHref } from '#/lib/jobs-view'
import {
  blockLimit,
  blocksOf,
  cleanedLength,
  docLabel,
  flagWords,
  kitCopy,
} from '#/lib/kit-view'
import { jobsOn, LENS_WORDS, lensItems, numbersIn } from '#/lib/lens'
import type { LensItem } from '#/lib/lens'
import { momentFor } from '#/lib/moments'
import { saveFile } from '#/lib/save-file'
import { stageChange } from '#/lib/tracking-view'
import { useMe } from '#/lib/useMe'

const CARD = 'rounded-xl border border-border bg-surface p-4'
const FIELD =
  'w-full rounded-lg border border-border bg-surface p-3 text-sm text-ink'

/** The name and contact line the page is drawn with: as last used, else the account's. */
function useWho() {
  const me = useMe()
  const account = me.data?.ok ? me.data.me : null
  const details = useQuery({
    queryKey: ['application-details'],
    queryFn: async () => {
      const result = await getDetails()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
    staleTime: 60_000,
  })
  const [last, setLast] = useState<Remembered | null>(null)
  useEffect(() => {
    const read = () => setLast(remembered(window.localStorage))
    read()
    window.addEventListener(WHO_CHANGED, read)
    return () => window.removeEventListener(WHO_CHANGED, read)
  }, [])
  const name = (last?.name || account?.displayName || '').trim()
  const contact = (
    last?.contact || contactLine(account?.email, details.data)
  ).trim()
  const ready = last !== null && !me.isPending && !details.isPending
  return { name, contact, ready }
}

/** The PDF's pages as pictures, so lines can be laid over them on any device. */
function usePages(data: string | undefined) {
  const [pages, setPages] = useState<string[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!data) return
    const run = { cancelled: false }
    const stopped = () => run.cancelled
    setFailed(false)
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
        const task = pdfjs.getDocument({ data: bytes })
        const doc = await task.promise
        const out: string[] = []
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n)
          const plain = page.getViewport({ scale: 1 })
          const viewport = page.getViewport({ scale: 1400 / plain.width })
          const canvas = document.createElement('canvas')
          canvas.width = Math.floor(viewport.width)
          canvas.height = Math.floor(viewport.height)
          await page.render({ canvas, viewport }).promise
          out.push(canvas.toDataURL())
        }
        await task.destroy()
        if (!stopped()) setPages(out)
      } catch {
        if (!stopped()) setFailed(true)
      }
    })()
    return () => {
      run.cancelled = true
    }
  }, [data])
  return { pages, failed }
}

function Page({
  src,
  number,
  lines,
  label,
  lit,
  selected,
  flagged,
  onPick,
}: {
  src: string
  number: number
  lines: LineBox[]
  label: (path: string) => string
  lit: ReadonlySet<string>
  selected: string | null
  flagged: ReadonlySet<string>
  onPick: (path: string) => void
}) {
  return (
    <div className="relative bg-white shadow-sm">
      <img src={src} alt={`Page ${number}`} className="block w-full" />
      {lines.map((line, i) => {
        const tone =
          selected === line.path
            ? 'bg-[#b04a27]/15 ring-2 ring-[#b04a27]'
            : lit.has(line.path)
              ? 'bg-[#1f9d80]/20 ring-2 ring-[#0b5e50]'
              : flagged.has(line.path)
                ? 'bg-[#f2b84b]/25 ring-2 ring-[#9a6700]'
                : 'hover:bg-[#b04a27]/10'
        return (
          <button
            key={i}
            type="button"
            data-path={line.path}
            aria-label={label(line.path)}
            aria-pressed={selected === line.path}
            className={`absolute cursor-pointer rounded-sm ${tone}`}
            style={{
              left: `${line.x * 100}%`,
              top: `${line.y * 100}%`,
              width: `${line.w * 100}%`,
              height: `${line.h * 100}%`,
            }}
            onClick={() => onPick(line.path)}
          />
        )
      })}
    </div>
  )
}

/**
 * The document as it will be saved, with every statement pressable, what the job asks
 * for beside it, and one button to apply.
 */
export function CvViewer({
  jobId,
  trackId,
  version,
  documents,
  job,
  editable,
  saving,
  saveError,
  onSave,
}: {
  jobId: string
  trackId: string | null
  version: KitVersion
  /** The latest CV and letter, for applying with both at once. */
  documents: KitVersion[]
  job?: JobFull
  editable: boolean
  saving: boolean
  saveError: string | null
  /** Resolves to whether the change was saved. */
  onSave: (change: KitEdit) => Promise<boolean>
}) {
  const who = useWho()
  const [selected, setSelected] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [asked, setAsked] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [place, setPlace] = useState('')
  const [numbers, setNumbers] = useState<string | null>(null)
  const [added, setAdded] = useState<Record<string, string>>({})
  const [zoom, setZoom] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const client = useQueryClient()

  const preview = useQuery({
    queryKey: ['kit-preview', version.id, who.name, who.contact],
    enabled: who.ready && who.name !== '',
    queryFn: async (): Promise<KitPreview> => {
      const result = await previewKit(jobId, version.id, {
        name: who.name,
        ...(who.contact ? { contact: who.contact } : {}),
      })
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    // A saved version never changes, so its page is drawn once.
    staleTime: Infinity,
    retry: false,
    placeholderData: (before) => before,
  })
  const fit = useQuery({
    queryKey: ['fit-evaluations', jobId],
    queryFn: async () => {
      const result = await getJobEvaluations(jobId)
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
  })
  const { pages, failed } = usePages(preview.data?.data)

  const blocks = blocksOf(version.content)
  const byPath = new Map(blocks.map((b) => [b.path, b]))
  const evaluation = fit.data?.find((e) => e.trackId === trackId)
  const items: LensItem[] =
    version.content.docType === 'cv' && evaluation
      ? lensItems(evaluation.requirements, version.content, added)
      : []
  const chosen = items.find((i) => i.need === asked) ?? null
  const lit = new Set(chosen?.paths ?? [])
  const flagged = new Set(
    blocks.filter((b) => b.block.flags.length > 0).map((b) => b.path),
  )
  const places = jobsOn(version.content)
  const current = selected ? byPath.get(selected) : undefined
  const limit = blockLimit(adding ? 'entries' : (selected ?? ''))
  const over = cleanedLength(text) > limit
  const open = adding || current !== undefined

  useEffect(() => {
    if (open) box.current?.focus()
  }, [open, selected])

  function close() {
    setSelected(null)
    setAdding(false)
    setNumbers(null)
    setText('')
  }

  function pick(path: string) {
    const found = byPath.get(path)
    if (!found) return
    setAdding(false)
    setSelected(path)
    setText(found.block.text)
  }

  async function save() {
    if (!adding) {
      if (selected && (await onSave({ path: selected, action: 'edit', text })))
        close()
      return
    }
    // A new number becomes a fact about the person: ask once that it is true.
    const found = numbersIn(text).join(', ')
    if (found && numbers !== found) {
      setNumbers(found)
      return
    }
    const path = place || places.at(0)?.path
    if (!path || !(await onSave({ path, action: 'add', text }))) return
    if (asked) setAdded((old) => ({ ...old, [asked]: text.trim() }))
    close()
    await client.invalidateQueries({ queryKey: ['profile'] })
  }

  const label = (path: string) => {
    const found = byPath.get(path)
    return found
      ? `${editable ? 'Change' : 'Read'} ${found.where}: ${found.block.text.slice(0, 40)}`
      : path
  }

  return (
    <div className="flex flex-col gap-3">
      {job ? (
        <Apply jobId={jobId} job={job} documents={documents} who={who} />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          Press a line to change it. Looking and changing are free.
        </p>
        <button
          type="button"
          className={BTN}
          aria-pressed={zoom}
          onClick={() => setZoom((z) => !z)}
        >
          {zoom ? 'Whole page' : 'Bigger text'}
        </button>
      </div>

      <div
        className={`grid gap-4 ${items.length > 0 || open ? 'lg:grid-cols-[minmax(0,1fr)_280px]' : ''}`}
      >
        <div className="max-h-[80vh] overflow-auto rounded-xl border border-border bg-surface-sunken p-2">
          {who.ready && who.name === '' ? (
            <p className="p-4 text-sm text-muted">
              Add your name under “Download” below to see the page.
            </p>
          ) : preview.isError || failed ? (
            <p role="alert" className="p-4 text-sm text-muted">
              The page could not be drawn. The list of lines below still works.
            </p>
          ) : pages === null ? (
            <p role="status" className="p-8 text-center text-sm text-muted">
              Drawing your {docLabel(version.content.docType).toLowerCase()}…
            </p>
          ) : (
            <div
              className={`mx-auto flex max-w-[720px] flex-col gap-3 ${zoom ? 'w-[175%] max-w-none sm:w-[140%]' : ''}`}
            >
              {pages.map((src, i) => (
                <Page
                  key={i}
                  src={src}
                  number={i + 1}
                  lines={
                    preview.data?.lines.filter((l) => l.page === i + 1) ?? []
                  }
                  label={label}
                  lit={lit}
                  selected={selected}
                  flagged={flagged}
                  onPick={pick}
                />
              ))}
            </div>
          )}
        </div>

        {open ? (
          <section
            aria-label={adding ? 'Add a line' : 'Change this line'}
            className={`${CARD} flex flex-col gap-2 self-start max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:max-h-[75vh] max-lg:overflow-auto max-lg:rounded-b-none max-lg:shadow-2xl lg:sticky lg:top-4`}
          >
            <h3 className="font-display text-base font-bold text-ink">
              {adding ? 'Add a line' : 'Change this line'}
            </h3>
            {adding ? (
              <>
                <p className="text-xs text-muted">
                  For “{asked}”. Say what you did, in your own words. It is also
                  saved to your profile.
                </p>
                <label className="flex flex-col gap-1 text-xs font-bold text-muted">
                  Which job?
                  <select
                    className={`${FIELD} font-normal`}
                    value={place || (places.at(0)?.path ?? '')}
                    onChange={(e) => setPlace(e.target.value)}
                  >
                    {places.map((p) => (
                      <option key={p.path} value={p.path}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <>
                {current?.block.flags.map((f) => (
                  <p key={f} className="text-xs font-bold text-warn-ink">
                    {flagWords(f, current.block.numbers)}
                  </p>
                ))}
              </>
            )}
            <label className="flex flex-col gap-1 text-xs font-bold text-muted">
              Your words
              <textarea
                ref={box}
                className={`${FIELD} min-h-28 font-normal`}
                value={text}
                readOnly={!editable}
                aria-invalid={over ? true : undefined}
                onChange={(e) => {
                  setText(e.target.value)
                  setNumbers(null)
                }}
              />
            </label>
            {over ? (
              <p className="text-xs font-bold text-bad-ink">
                Shorten it to {limit} characters.
              </p>
            ) : null}
            {numbers ? (
              <p role="alert" className="text-xs font-bold text-warn-ink">
                You wrote {numbers}. If that is true, press the button again.
              </p>
            ) : null}
            {saveError ? (
              <p role="alert" className="text-xs font-bold text-bad-ink">
                {saveError}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {editable ? (
                <button
                  type="button"
                  className={BTN_PRIMARY}
                  disabled={saving || over || text.trim() === ''}
                  onClick={() => void save()}
                >
                  {saving ? 'Saving…' : adding ? 'Add to my CV' : 'Save'}
                </button>
              ) : null}
              {editable && !adding && current?.canRemove ? (
                <button
                  type="button"
                  className={BTN}
                  disabled={saving}
                  onClick={() => {
                    void onSave({ path: current.path, action: 'remove' }).then(
                      (ok) => {
                        if (ok) close()
                      },
                    )
                  }}
                >
                  Remove
                </button>
              ) : null}
              <button type="button" className={BTN} onClick={close}>
                Cancel
              </button>
            </div>
          </section>
        ) : items.length > 0 ? (
          <section
            aria-label="What they ask for"
            className={`${CARD} flex flex-col gap-2 self-start max-lg:order-first lg:sticky lg:top-4`}
          >
            <h3 className="font-display text-base font-bold text-ink">
              What they ask for
            </h3>
            <p className="text-xs text-muted">
              Your CV shows {items.filter((i) => i.status === 'shown').length}{' '}
              of {items.length}. From the fit check, which can be wrong.
            </p>
            <ul className="flex max-h-72 flex-col gap-1.5 overflow-auto">
              {items.map((item) => (
                <li key={item.need}>
                  <button
                    type="button"
                    aria-pressed={asked === item.need}
                    className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 py-1 text-left text-sm font-bold text-ink ${asked === item.need ? 'border-ink bg-surface-muted' : 'border-border'}`}
                    onClick={() =>
                      setAsked(asked === item.need ? null : item.need)
                    }
                  >
                    <span className="break-words">{item.need}</span>
                    <span
                      className={`shrink-0 text-xs ${item.status === 'shown' ? 'text-accent-soft-ink' : 'text-warn-ink'}`}
                    >
                      {LENS_WORDS[item.status]}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {chosen && chosen.status !== 'shown' ? (
              <div className="flex flex-col gap-2 rounded-lg bg-warn-bg p-3">
                <p className="text-sm text-warn-ink">
                  Have you done this in a job? One line makes it count. If not,
                  leave it out.
                </p>
                {editable && places.length > 0 ? (
                  <button
                    type="button"
                    className={BTN_PRIMARY}
                    onClick={() => {
                      setText('')
                      setAdding(true)
                      setSelected(null)
                    }}
                  >
                    Yes, add a line
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  )
}

/** Download both documents, open the posting, then ask whether it was sent. */
function Apply({
  jobId,
  job,
  documents,
  who,
}: {
  jobId: string
  job: JobFull
  documents: KitVersion[]
  who: { name: string; contact: string; ready: boolean }
}) {
  const client = useQueryClient()
  const { celebrate } = useCelebrations()
  const [step, setStep] = useState<'start' | 'working' | 'ask' | 'sent'>(
    'start',
  )
  const [problem, setProblem] = useState<string | null>(null)
  const posting = safeHref(job.sourceUrl)
  const files = documents.filter((d) => d.docType !== 'answers')
  const toFix = files.reduce((n, d) => n + d.factCheck.flagged, 0)
  const applied = job.stage !== 'saved' && job.stage !== 'preparing'

  async function apply() {
    setProblem(null)
    // Opened at once: a window asked for after the downloads would be blocked.
    if (posting) window.open(posting, '_blank', 'noopener,noreferrer')
    setStep('working')
    for (const doc of files) {
      const result = await exportKit(jobId, doc.id, {
        format: 'pdf',
        name: who.name,
        ...(who.contact ? { contact: who.contact } : {}),
      })
      if (!result.ok) {
        setProblem(kitCopy(result.code).body)
        setStep('start')
        return
      }
      saveFile(result.data.blob, result.data.filename)
    }
    remember(window.localStorage, { name: who.name, contact: who.contact })
    setStep('ask')
  }

  async function sent() {
    setProblem(null)
    const before = await appliedCount()
    const result = await trackJob(job.id, stageChange('applied', job))
    if (!result.ok) {
      setProblem('That was not saved. Try again.')
      return
    }
    client.setQueryData(['job-workspace', job.id], result.data)
    const moment = momentFor(job, result.data, before ?? 1)
    if (moment) celebrate(moment)
    setStep('sent')
    await client.invalidateQueries({ queryKey: ['jobs'] })
  }

  if (applied && step !== 'sent') return null
  return (
    <section aria-label="Apply" className={`${CARD} flex flex-col gap-2`}>
      {step === 'sent' ? (
        <p role="status" className="text-sm font-bold text-ink">
          Sent. We set a reminder to follow up in a week.
        </p>
      ) : step === 'ask' ? (
        <>
          <p className="text-sm font-bold text-ink">Did you send it?</p>
          <p className="text-xs text-muted">
            Your files are in your downloads.
            {posting ? ' The posting opened in a new tab.' : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={BTN_PRIMARY}
              onClick={() => void sent()}
            >
              Yes, I sent it
            </button>
            <button
              type="button"
              className={BTN}
              onClick={() => setStep('start')}
            >
              Not yet
            </button>
          </div>
        </>
      ) : (
        <>
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={step === 'working' || toFix > 0 || who.name === ''}
            onClick={() => void apply()}
          >
            {step === 'working' ? 'Getting your files…' : 'Apply'}
          </button>
          <p className="text-xs text-muted">
            {toFix > 0
              ? `${toFix} ${toFix === 1 ? 'line needs' : 'lines need'} you first. They are marked on the page.`
              : `Downloads your ${files.map((d) => docLabel(d.docType).toLowerCase()).join(' and ')}${posting ? ' and opens the posting' : ''}. Nothing is sent for you.`}
          </p>
        </>
      )}
      {problem ? (
        <p role="alert" className="text-xs font-bold text-bad-ink">
          {problem}
        </p>
      ) : null}
    </section>
  )
}
