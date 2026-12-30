import { PostGone, PostOpened } from '#/components/jobs/post-check'
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import { AnswerSheet } from '#/components/jobs/answer-sheet'
import { remember } from '#/lib/export-contact'
import { getJobEvaluations, previewKit } from '#/lib/jobs-api'
import type {
  JobFull,
  KitEdit,
  KitPreview,
  KitVersion,
  LineBox,
} from '#/lib/jobs-api'
import {
  blockLimit,
  blocksOf,
  cleanedLength,
  docLabel,
  flagWords,
} from '#/lib/kit-view'
import { jobsOn, LENS_WORDS, lensItems, numbersIn } from '#/lib/lens'
import type { LensItem } from '#/lib/lens'
import { fixLine } from '#/lib/today'
import { applyFiles, applyNote, useApply } from '#/lib/use-apply'
import { useWho } from '#/lib/use-who'

const CARD = 'rounded-xl border border-border bg-surface p-4'
const FIELD =
  'w-full rounded-lg border border-border bg-surface p-3 text-sm text-ink'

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

/** The document drawn as pages. A saved version never changes, so it is drawn once. */
function usePreview(
  jobId: string,
  version: KitVersion,
  who: ReturnType<typeof useWho>,
) {
  return useQuery({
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
}

/** The top of the first page, as a picture to press. */
export function CvPeek({
  jobId,
  version,
  onOpen,
  small = false,
}: {
  jobId: string
  version: KitVersion
  onOpen: () => void
  small?: boolean
}) {
  const who = useWho()
  const preview = usePreview(jobId, version, who)
  const { pages, failed } = usePages(preview.data?.data)
  const page = pages?.at(0)
  if (who.ready && who.name === '') return <NameForm contact={who.contact} />
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`relative block w-full overflow-hidden rounded-xl border border-border bg-white text-left ${small ? 'h-56' : 'h-80'}`}
    >
      {page ? (
        <img src={page} alt="" className="block w-full" />
      ) : (
        <span role="status" className="block p-8 text-center text-[#4a4944]">
          {preview.isError || failed
            ? 'The page could not be drawn here.'
            : 'Drawing your CV…'}
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-white from-60% to-transparent pt-12 pb-3 text-center text-sm font-bold text-[#1a1a18]">
        Tap to read or change
      </span>
    </button>
  )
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
  plain = false,
  fixNow = false,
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
  /** Without the list of what the job asks for. */
  plain?: boolean
  /** Open the first line that needs the person. */
  fixNow?: boolean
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

  const preview = usePreview(jobId, version, who)
  const fit = useQuery({
    queryKey: ['fit-evaluations', jobId],
    enabled: !plain,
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
    !plain && version.content.docType === 'cv' && evaluation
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
  const firstFlag = (
    blocks.find((b) => b.block.flags.length > 0) ?? blocks.at(0)
  )?.path
  useEffect(() => {
    if (fixNow && firstFlag) pick(firstFlag)
    // Only when asked: a line fixed since must not open the next by itself.
  }, [fixNow])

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
      {job ? <Apply job={job} documents={documents} /> : null}

      <div className={`flex flex-wrap items-center justify-between gap-2`}>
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
        <div
          className={`${plain ? '' : 'max-h-[80vh]'} overflow-auto rounded-xl border border-border bg-surface-sunken p-2`}
        >
          {who.ready && who.name === '' ? (
            <NameForm contact={who.contact} />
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

/** One button to apply from the job page, then the question whether it was sent. */
function Apply({ job, documents }: { job: JobFull; documents: KitVersion[] }) {
  const {
    who,
    posting,
    busy,
    problem,
    post,
    opening,
    opened,
    asking,
    apply,
    sent,
    notYet,
  } = useApply(job)
  const [done, setDone] = useState(false)
  const files = applyFiles(documents)
  const fix = fixLine(files.reduce((n, d) => n + d.factCheck.flagged, 0))
  const applied = job.stage !== 'saved' && job.stage !== 'preparing'

  if (applied && !done) return null
  return (
    <section aria-label="Apply" className={`${CARD} flex flex-col gap-2`}>
      {done ? (
        <p role="status" className="text-sm font-bold text-ink">
          Sent. We set a reminder to follow up in a week.
        </p>
      ) : asking ? (
        <>
          <p className="text-sm font-bold text-ink">Did you send it?</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={BTN_PRIMARY}
              disabled={busy}
              onClick={() => void sent().then((ok) => ok && setDone(true))}
            >
              Yes, I sent it
            </button>
            <button type="button" className={BTN} onClick={notYet}>
              Not yet
            </button>
          </div>
          <AnswerSheet documents={files} />
        </>
      ) : post.state === 'gone' ? (
        <PostGone onAgain={() => void post.checkAgain()} />
      ) : opening ? (
        <PostOpened busy={busy} onAnswer={(yes) => void opened(yes, files)} />
      ) : (
        <>
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={
              busy ||
              fix !== null ||
              who.name === '' ||
              post.state === 'checking'
            }
            onClick={() => void apply(files)}
          >
            {busy
              ? 'Getting your files…'
              : post.state === 'checking'
                ? 'Checking the job post…'
                : 'Apply'}
          </button>
          <p className="text-xs text-muted">
            {fix !== null
              ? `${fix} first. Look for the marked lines.`
              : applyNote(files, posting)}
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

/** The page needs a name on it. Asked once, then remembered on this browser. */
function NameForm({ contact }: { contact: string }) {
  const [name, setName] = useState('')
  return (
    <form
      className="flex flex-col gap-2 p-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (name.trim())
          remember(window.localStorage, { name: name.trim(), contact })
      }}
    >
      <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
        Your name, as it should read on your CV
        <input
          className={`${FIELD} font-normal`}
          value={name}
          maxLength={80}
          autoComplete="name"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <button type="submit" className={`${BTN_PRIMARY} self-start`}>
        Save
      </button>
    </form>
  )
}
