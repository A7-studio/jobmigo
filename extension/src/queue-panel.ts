import { problemText } from './api'
import type { QueueView, Reply, Send } from './messages'
import { el, makeBox } from './panel'
import type { Box, KnownJob } from './panel'
import { looksLike, pageNames } from './queue'
import type { Next, QueueJob } from './queue'

/** The job being applied to from the queue (private build only). */
export type PanelQueue = {
  job: QueueJob
  /** The page names both the company and the title, so there is nothing to ask. */
  certain: boolean
  link: () => Promise<Reply<unknown>>
  next: (applied: boolean) => Promise<Reply<Next>>
}

const named = (job: QueueJob) => `${job.title} at ${job.company}`

export function problem(code: string): string {
  if (code === 'queue_moved') {
    return 'You have moved on to another job in the queue. Reload this page to see it.'
  }
  if (code === 'not_matched') {
    return 'Jobmigo could not find this job to mark it. Mark it as applied on the Apply page.'
  }
  return problemText(code)
}

/** "I submitted it" and "Skip", which both lead to the next job in the queue. */
function nextRow(
  { job, next }: Pick<PanelQueue, 'job' | 'next'>,
  { show, close }: Box,
): Node[] {
  const status = el('p', '', 'muted')
  status.setAttribute('role', 'status')
  const submitted = el('button', 'I submitted it, next job')
  const skip = el('button', 'Skip for now', 'quiet')
  const go = async (applied: boolean) => {
    submitted.disabled = skip.disabled = true
    status.textContent = applied
      ? `Marking ${named(job)} as applied…`
      : 'Moving on…'
    const result = await next(applied)
    if (!result.ok) {
      submitted.disabled = skip.disabled = false
      status.textContent = problem(result.code)
      return
    }
    // With a next job, this tab is already on its way there.
    if (result.data.job) return
    const done = el('button', 'Close', 'quiet')
    done.addEventListener('click', close)
    const row = el('div', '', 'row')
    row.append(done)
    show(
      el('h2', 'That was the last one'),
      el('p', 'No more jobs are waiting in your queue.', 'muted'),
      row,
    )
  }
  submitted.addEventListener('click', () => void go(true))
  skip.addEventListener('click', () => void go(false))
  const row = el('div', '', 'row')
  row.append(submitted, skip)
  return [status, row]
}

/** What the panel shows and does differently for a queue job. */
export function knownJob(queue: PanelQueue): KnownJob {
  const { job } = queue
  return {
    jobId: job.jobId,
    certain: queue.certain,
    confirm: queue.link,
    problem,
    filling: () => [el('h2', 'Filling the form…'), el('p', named(job))],
    ask: (yes, no, note) => {
      const row = el('div', '', 'row')
      row.append(yes, no)
      return [
        el('h2', 'Is this form for this job?'),
        el('p', named(job)),
        el(
          'p',
          'Check the company and title on the page. Yes attaches the CV made for this job.',
          'muted',
        ),
        ...(note ? [el('p', note)] : []),
        row,
      ]
    },
    heading: () => el('p', `Applying to ${named(job)}`, 'ai'),
    finish: (box) => nextRow(queue, box),
  }
}

/** On the page after a queue form was filled: the person says whether they submitted. */
export function mountSubmitted(
  doc: Document,
  queue: Pick<PanelQueue, 'job' | 'next'>,
): HTMLElement {
  const box = makeBox(doc)
  const notYet = el('button', 'Not yet', 'quiet')
  notYet.addEventListener('click', box.close)
  const row = el('div', '', 'row')
  row.append(notYet)
  box.show(
    el('h2', 'Did you submit it?'),
    el('p', named(queue.job)),
    ...nextRow(queue, box),
    row,
  )
  return box.hostEl
}

/** What the page script needs while a queue job is being applied to; null when none is. */
export async function readQueue(send: Send) {
  const reply = await send<QueueView>({ type: 'queue' })
  const job = reply.ok ? reply.data.current : null
  if (!reply.ok || !job) return null
  const { filledHere } = reply.data
  const next: PanelQueue['next'] = (applied) =>
    send<Next>({ type: 'queue-next', jobId: job.jobId, applied })
  return {
    /** How long to look for a form: less when it was filled here and may be gone. */
    waitMs: filledHere ? 4_000 : 10_000,
    /** Submitting often leads to a thank-you page, where the panel would be gone. */
    noForm: (doc: Document) => {
      if (filledHere) mountSubmitted(doc, { job, next })
    },
    known: (doc: Document, url: string, href: string) =>
      knownJob({
        job,
        certain: looksLike(job, pageNames(doc, href)),
        link: () => send({ type: 'queue-link', jobId: job.jobId, url }),
        next,
      }),
  }
}
