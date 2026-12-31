import { useEffect, useRef, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN, Problem, Working } from '#/components/cv/parts'
import { Ask, BIG, BIG_PLAIN, Quiet } from '#/components/discovery/ask'
import { AddCv, ChooseFile, NoCv } from '#/components/first/add-cv'
import { CheckCv } from '#/components/first/check-cv'
import { WhereWork } from '#/components/first/where-work'
import { LANDING_PATH } from '#/lib/app-nav'
import { deleteCv, listCvs, startParse, uploadCv, writeCv } from '#/lib/cv-api'
import type { Result } from '#/lib/cv-api'
import {
  POLL_INTERVAL_MS,
  POLL_LIMIT_MS,
  copyFor,
  shouldKeepPolling,
  validateFile,
} from '#/lib/cv-view'
import type { Copy, CvRow } from '#/lib/cv-view'
import { TYPED_FILE, stepFor } from '#/lib/first-visit'
import { showPlanGate } from '#/lib/plan-gate'
import { confirmAll, getProfile } from '#/lib/profile-api'
import { saveSetup, startSearch } from '#/lib/save-setup'
import { roleSuggestions, setupCopy } from '#/lib/setup-view'
import { listTracks } from '#/lib/tracks-api'

export const Route = createFileRoute('/_app/onboarding')({
  head: () => ({ meta: [{ title: 'Your CV | Jobmigo' }] }),
  component: FirstVisit,
})

const SLOW_AFTER_MS = 90_000

class CvError extends Error {
  readonly code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

async function read<T>(call: Promise<Result<T>>): Promise<T> {
  const result = await call
  if (!result.ok) throw new CvError(result.code)
  return result.data
}

/** Three questions: your CV, whether we read it right, and where you can work. */
function FirstVisit() {
  const { user } = Route.useRouteContext()
  const guest = user.isAnonymous === true
  const client = useQueryClient()
  const navigate = useNavigate()
  const startedRef = useRef<number | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Copy | null>(null)
  const [none, setNone] = useState(false)
  const [removing, setRemoving] = useState(false)

  const list = useQuery({
    queryKey: ['cvs'],
    queryFn: async () => (await read(listCvs())).items,
    refetchInterval: (query) => {
      if (query.state.data?.[0]?.parseStatus !== 'parsing') return false
      const started = startedRef.current
      return started === null ||
        shouldKeepPolling('parsing', started, Date.now())
        ? POLL_INTERVAL_MS
        : false
    },
  })
  const cv: CvRow | null = list.data?.[0] ?? null
  const parsed = cv?.parseStatus === 'parsed'
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: () => read(getProfile()),
    enabled: parsed,
    retry: false,
  })
  const tracks = useQuery({
    queryKey: ['tracks'],
    queryFn: () => read(listTracks()),
    enabled: parsed,
    retry: false,
  })
  // A profile read from an earlier CV must not be shown for this one.
  const mine = profile.data?.cvId === cv?.id ? profile.data : undefined
  const step = stepFor(cv, mine, tracks.data)
  const reading = step.kind === 'reading'

  // How long it takes drives the "taking longer" and "check again" notes.
  useEffect(() => {
    if (!reading) {
      startedRef.current = null
      setElapsedMs(0)
      return
    }
    startedRef.current ??= Date.now()
    const timer = setInterval(
      () => setElapsedMs(Date.now() - (startedRef.current ?? Date.now())),
      5_000,
    )
    return () => clearInterval(timer)
  }, [reading])

  // Reading made a new profile: fetch it, not the one of the CV before.
  const stale = parsed && profile.data !== undefined && mine === undefined
  useEffect(() => {
    if (stale) void client.invalidateQueries({ queryKey: ['profile'] })
  }, [stale, client])

  const lost = [list.error, profile.error, tracks.error].find(
    (e) => e instanceof CvError,
  )
  const lostCode = lost?.code ?? null
  const unauthorized = lostCode === 'unauthorized'
  useEffect(() => {
    if (unauthorized) void navigate({ to: '/sign-in' })
  }, [unauthorized, navigate])

  // A new question: start at its title.
  const shown = `${step.kind}${none}`
  const before = useRef<string | null>(null)
  useEffect(() => {
    if (list.isPending) return
    if (before.current !== null && before.current !== shown)
      heading.current?.focus()
    before.current = shown
  }, [shown, list.isPending])

  function fail(code: string) {
    showPlanGate(code)
    if (code === 'unauthorized') void navigate({ to: '/sign-in' })
    else setProblem(copyFor(code))
  }

  /** One thing at a time: do it, then show where that leaves the person. */
  async function act(work: () => Promise<void>) {
    setProblem(null)
    setBusy(true)
    try {
      await work()
      await client.invalidateQueries({ queryKey: ['cvs'] })
    } finally {
      setBusy(false)
      setRemoving(false)
    }
  }

  async function begin(id: string) {
    const started = await startParse(id)
    if (!started.ok) fail(started.code)
    startedRef.current = Date.now()
  }

  /** One CV at a time: the new one takes the place of the last. */
  const add = (give: () => Promise<Result<CvRow>>) =>
    act(async () => {
      if (cv) {
        const removed = await deleteCv(cv.id)
        if (!removed.ok && removed.code !== 'not_found')
          return fail(removed.code)
      }
      const added = await give()
      if (!added.ok) return fail(added.code)
      setNone(false)
      await begin(added.data.id)
    })

  function chooseFile(file: File) {
    const check = validateFile(file)
    if (check.ok) void add(() => uploadCv(file))
    else fail(check.code)
  }

  const remove = () =>
    act(async () => {
      if (!cv) return
      const removed = await deleteCv(cv.id)
      if (!removed.ok && removed.code !== 'not_found') fail(removed.code)
      client.removeQueries({ queryKey: ['profile'] })
    })

  const right = () =>
    act(async () => {
      const said = await confirmAll()
      if (!said.ok) return fail(said.code)
      await client.invalidateQueries({ queryKey: ['profile'] })
    })

  const where = (change: Record<string, unknown>) =>
    act(async () => {
      const failed = await saveSetup(change)
      if (failed !== null) {
        setProblem({ ...setupCopy(failed), retry: false, another: false })
        return
      }
      if (!guest) startSearch(client)
      await navigate({ to: LANDING_PATH })
      void client.invalidateQueries({ queryKey: ['tracks'] })
    })

  const another = removing ? (
    <div
      role="group"
      aria-label="Use another CV"
      className="flex flex-col gap-3 text-sm text-ink"
    >
      <p>
        This deletes the CV you added and everything we made from it: your
        changes, your fit checks and the CVs and letters we wrote for jobs. It
        cannot be undone.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          className={BIG_PLAIN}
          disabled={busy}
          onClick={() => void remove()}
        >
          {busy ? 'Deleting…' : 'Delete it'}
        </button>
        <button
          type="button"
          className={BIG}
          disabled={busy}
          onClick={() => setRemoving(false)}
        >
          Keep it
        </button>
      </div>
    </div>
  ) : (
    <Quiet disabled={busy} onClick={() => setRemoving(true)}>
      Use another CV
    </Quiet>
  )

  const again = (
    <button
      type="button"
      className={BTN}
      onClick={() => {
        for (const q of [list, profile, tracks]) if (q.isError) void q.refetch()
      }}
    >
      Try again
    </button>
  )

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <h1 className="sr-only">Your CV</h1>
      {problem && step.kind !== 'failed' ? (
        <Problem title={problem.title} body={problem.body} />
      ) : null}

      {lostCode && !unauthorized ? (
        <Problem
          title={copyFor(lostCode).title}
          body="What you added is safe. Try again in a moment."
        >
          {again}
        </Problem>
      ) : list.isPending || step.kind === 'loading' ? (
        <div
          role="status"
          aria-label="Loading"
          className="h-40 animate-pulse rounded-2xl bg-surface-sunken"
        />
      ) : step.kind === 'add' ? (
        none ? (
          <NoCv
            heading={heading}
            busy={busy}
            onWrite={(text) => void add(() => writeCv(text))}
            onBack={() => setNone(false)}
          />
        ) : (
          <AddCv
            heading={heading}
            busy={busy}
            onFile={chooseFile}
            onNone={() => setNone(true)}
          />
        )
      ) : step.kind === 'read' ? (
        <Ask about="1 of 3" question="Shall we read it?" heading={heading}>
          <p className="break-words text-ink">
            You added {step.cv.filename}. We have not read it yet.
          </p>
          <button
            type="button"
            className={BIG}
            disabled={busy}
            onClick={() => void act(() => begin(step.cv.id))}
          >
            {busy ? 'Starting…' : 'Yes, read it'}
          </button>
          {another}
        </Ask>
      ) : step.kind === 'reading' ? (
        <div role="status">
          <Ask about="1 of 3" question="Reading your CV" heading={heading}>
            <Working label="Reading your CV" />
            {elapsedMs >= POLL_LIMIT_MS ? (
              <>
                <p className="text-ink">
                  This is taking much longer than usual.
                </p>
                <button
                  type="button"
                  className={BIG_PLAIN}
                  onClick={() => {
                    startedRef.current = Date.now()
                    setElapsedMs(0)
                    void list.refetch()
                  }}
                >
                  Check again
                </button>
              </>
            ) : (
              <p className="text-ink">
                {elapsedMs >= SLOW_AFTER_MS
                  ? 'This is taking longer than usual. You can leave this page; we keep reading.'
                  : 'This takes about a minute. We show you what we found.'}
              </p>
            )}
          </Ask>
        </div>
      ) : step.kind === 'failed' ? (
        <Ask
          about="1 of 3"
          question={(problem ?? step.copy).title}
          heading={heading}
        >
          <p role="alert" className="text-ink">
            {(problem ?? step.copy).body}
          </p>
          {step.copy.retry ? (
            <button
              type="button"
              className={BIG}
              disabled={busy}
              onClick={() => void act(() => begin(step.cv.id))}
            >
              {busy ? 'Starting…' : 'Try again'}
            </button>
          ) : null}
          {step.cv.filename === TYPED_FILE ? (
            <button
              type="button"
              className={step.copy.retry ? BIG_PLAIN : BIG}
              disabled={busy}
              onClick={() => {
                setNone(true)
                void remove()
              }}
            >
              Write it again
            </button>
          ) : (
            <ChooseFile
              label="Choose another file"
              plain={step.copy.retry}
              busy={busy}
              disabled={busy}
              onFile={chooseFile}
            />
          )}
        </Ask>
      ) : step.kind === 'check' && mine ? (
        <CheckCv
          heading={heading}
          profile={mine}
          busy={busy}
          onYes={() => void right()}
        >
          {another}
        </CheckCv>
      ) : step.kind === 'where' ? (
        <WhereWork
          heading={heading}
          suggested={roleSuggestions(mine ?? null)}
          busy={busy}
          guest={guest}
          onSave={(change) => void where(change)}
        />
      ) : step.kind === 'done' ? (
        <Ask question="We have your CV" heading={heading}>
          <p className="break-words text-ink">{step.cv.filename}</p>
          <Link to="/profile" className={BIG}>
            See or change it
          </Link>
          {another}
        </Ask>
      ) : null}
    </div>
  )
}
