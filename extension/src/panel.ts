import { problemText } from './api'
import type { Answer, Applied, Reply, Send, Start } from './messages'
import { RESUME_TEXT, SKIP_TEXT } from './types'
import type { FillData, FillReport, OpenQuestion, ResumeOutcome } from './types'

/** A job this form is already known, or thought, to be for. */
export type KnownJob = {
  jobId: string
  /** The page plainly names the job, so there is nothing to ask. */
  certain: boolean
  /** Runs before anything is filled; a refusal stops the fill. */
  confirm: () => Promise<Reply<unknown>>
  problem: (code: string) => string
  filling: () => Node[]
  ask: (yes: Node, no: Node, note?: string) => Node[]
  heading: () => Node
  /** The last part of the panel after filling, in place of "mark as applied". */
  finish: (box: Box) => Node[]
}

export type PanelDeps = {
  known?: KnownJob
  send: Send
  host: string
  url: string
  fill: (data: FillData) => Promise<FillReport>
  resume: () => Promise<ResumeOutcome>
  questions?: () => OpenQuestion[]
}

const CSS = `
:host{all:initial}
.box{position:fixed;right:16px;bottom:16px;z-index:2147483647;width:320px;max-height:70vh;overflow:auto;
 font:14px/1.4 system-ui,sans-serif;color:#1d1d1f;background:#fff;border:1px solid #d0d0d5;border-radius:14px;
 box-shadow:0 8px 30px rgba(0,0,0,.18);padding:14px}
h2{margin:0 0 4px;font-size:15px}p{margin:4px 0}.muted{color:#5b5b63;font-size:13px}
button{font:inherit;font-weight:700;min-height:40px;border-radius:999px;border:1px solid #1f6f5b;background:#1f6f5b;color:#fff;padding:0 16px;cursor:pointer}
button.quiet{background:#fff;color:#1d1d1f;border-color:#c4c4cc}button:disabled{opacity:.6;cursor:default}
textarea{font:inherit;width:100%;box-sizing:border-box;min-height:90px;margin-top:6px;padding:8px;border:1px solid #c4c4cc;border-radius:8px}
.q{border-top:1px solid #e3e3e8;margin-top:8px;padding-top:8px}.ai{font-size:12px;font-weight:700;color:#1f6f5b}.warn{color:#8a4a00;font-size:13px}
ul{margin:6px 0 0;padding-left:18px}li{margin:2px 0}.row{display:flex;gap:8px;margin-top:10px}
`

/** What to tell the person when a drafted answer cannot be made. */
function answerProblem(code: string): string {
  if (code === 'quota_reached' || code === 'plan_required') {
    return 'You have used your allowance of drafted answers. Plan and billing in Jobmigo shows when it renews.'
  }
  return problemText(code)
}

/** Make an element with text; text goes in as text, never as markup. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
  className = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

export type Box = {
  hostEl: HTMLElement
  show: (...nodes: Node[]) => void
  close: () => void
}

/** The panel's own corner of the page, closed off from the page's styles and scripts. */
export function makeBox(doc: Document): Box {
  const hostEl = doc.createElement('div')
  hostEl.id = 'jobmigo-autofill'
  const root = hostEl.attachShadow({ mode: 'closed' })
  const style = doc.createElement('style')
  style.textContent = CSS
  const box = el('div', '', 'box')
  root.append(style, box)
  doc.body.appendChild(hostEl)
  const show = (...nodes: Node[]) => {
    box.replaceChildren(...nodes)
  }
  const close = () => hostEl.remove()
  return { hostEl, show, close }
}

/**
 * The small panel on an application form. It offers one action, Fill, and then shows
 * exactly what was filled and what was left for the person. It never submits anything.
 */
export function mountPanel(doc: Document, deps: PanelDeps): HTMLElement {
  const box = makeBox(doc)
  const { hostEl, show, close } = box
  // Dropped when the person says this form is for another job.
  let known = deps.known

  /** Nothing is filled until the person says this form is for the known job. */
  function ask(job: KnownJob, note?: string) {
    const yes = el('button', 'Yes, fill it')
    yes.addEventListener('click', () => void run(yes))
    const no = el('button', 'No, another job', 'quiet')
    no.addEventListener('click', () => {
      known = undefined
      home()
    })
    show(...job.ask(yes, no, note))
  }

  function home(note?: string) {
    const fill = el('button', 'Fill this form')
    fill.addEventListener('click', () => void run(fill))
    const closeButton = el('button', 'Close', 'quiet')
    closeButton.addEventListener('click', close)
    const row = el('div', '', 'row')
    row.append(fill, closeButton)
    show(
      el('h2', 'Jobmigo can fill this'),
      el(
        'p',
        'It uses details you confirmed. You review everything and press submit yourself.',
        'muted',
      ),
      ...(note ? [el('p', note)] : []),
      row,
    )
  }

  async function run(button?: HTMLButtonElement) {
    if (button) {
      button.disabled = true
      button.textContent = 'Filling…'
    }
    const job = known
    const stopped = (code: string) =>
      job ? ask(job, job.problem(code)) : home(problemText(code))
    if (job) {
      const confirmed = await job.confirm()
      if (!confirmed.ok) return stopped(confirmed.code)
    }
    const started = await deps.send<Start>({
      type: 'start',
      host: deps.host,
      ...(job ? { jobId: job.jobId } : {}),
    })
    if (!started.ok) return stopped(started.code)
    const report = await deps.fill({
      account: started.data.account,
      details: started.data.details,
    })
    const resume = await deps.resume()
    done({ ...report, resume }, started.data.usage.left)
  }

  /** Only after the person says they submitted: it never runs by itself. */
  async function markApplied(button: HTMLButtonElement, status: HTMLElement) {
    button.disabled = true
    const result = await deps.send<Applied>({ type: 'applied', url: deps.url })
    if (!result.ok) {
      button.disabled = false
      status.textContent = problemText(result.code)
      return
    }
    const { matched, already, title, company } = result.data
    const job = [title, company].filter(Boolean).join(' at ')
    status.textContent = !matched
      ? 'This job is not saved in Jobmigo, so there is nothing to update. Save it there to track it.'
      : already
        ? `${job || 'This job'} is already tracked past Saved in Jobmigo. Nothing changed.`
        : `${job || 'This job'} is now Applied in Jobmigo.`
    button.remove()
  }

  /** One open question: the person asks for a draft, edits it, and chooses to use it. */
  function questionBlock(question: OpenQuestion): Node {
    const block = el('div', '', 'q')
    const ask = el('button', 'Draft an answer')
    const status = el('p', '', 'muted')
    block.append(el('p', question.label), ask, status)
    ask.addEventListener('click', () => void draft())

    async function draft() {
      ask.disabled = true
      status.textContent = 'Drafting from your confirmed facts…'
      const result = await deps.send<Answer>({
        type: 'answer',
        url: deps.url,
        question: question.label,
      })
      ask.disabled = false
      if (!result.ok) {
        status.textContent = answerProblem(result.code)
        return
      }
      const { matched, text, sources, flags } = result.data
      if (!matched) {
        status.textContent =
          'This job is not saved in Jobmigo, so there are no facts to draft from. Save it there first.'
        return
      }
      ask.remove()
      status.remove()
      const box = el('textarea')
      box.value = text ?? ''
      const note = el('p', 'AI draft. Edit it, then use it.', 'ai')
      const basis = sources?.length
        ? el(
            'p',
            `Based on: ${sources.map((s) => s.label).join(', ')}`,
            'muted',
          )
        : null
      const warn = flags?.length
        ? el(
            'p',
            'Check this one: it may not be fully backed by your facts. Fix or remove anything you cannot stand behind.',
            'warn',
          )
        : null
      const use = el('button', 'Use this answer')
      const discard = el('button', 'Discard', 'quiet')
      const row = el('div', '', 'row')
      row.append(use, discard)
      use.addEventListener('click', () => {
        question.use(box.value)
        use.textContent = 'Added to the form'
        use.disabled = true
      })
      discard.addEventListener('click', () => {
        status.textContent = ''
        block.replaceChildren(el('p', question.label), ask, status)
      })
      block.append(
        note,
        box,
        ...(basis ? [basis] : []),
        ...(warn ? [warn] : []),
        row,
      )
    }
    return block
  }

  function done(report: FillReport, left: number) {
    const items: Node[] = [
      ...(known ? [known.heading()] : []),
      el('h2', `Filled ${report.filled.length} fields`),
      el('p', 'Check every field, then submit the form yourself.', 'muted'),
    ]
    const resume = report.resume
    if (resume) {
      items.push(
        el(
          'p',
          resume.status === 'attached'
            ? `Resume attached: ${resume.filename}. Check it is the one you want.`
            : RESUME_TEXT[resume.status],
        ),
      )
    }
    if (report.skipped.length > 0) {
      items.push(el('p', `Left for you (${report.skipped.length}):`))
      const list = el('ul')
      for (const skipped of report.skipped) {
        list.append(el('li', `${skipped.label}: ${SKIP_TEXT[skipped.reason]}`))
      }
      items.push(list)
    }
    const open = deps.questions?.() ?? []
    if (open.length > 0) {
      items.push(el('p', `Open questions (${open.length}):`))
      for (const question of open) items.push(questionBlock(question))
    }
    items.push(el('p', `${left} autofills left this period.`, 'muted'))
    if (known) return show(...items, ...known.finish(box))
    const status = el('p', '', 'muted')
    const mark = el('button', 'I submitted it: mark as applied')
    mark.addEventListener('click', () => void markApplied(mark, status))
    const closeButton = el('button', 'Close', 'quiet')
    closeButton.addEventListener('click', close)
    const row = el('div', '', 'row')
    row.append(mark, closeButton)
    items.push(status)
    items.push(row)
    show(...items)
  }

  if (!known) home()
  else if (known.certain) {
    show(...known.filling())
    void run()
  } else ask(known)
  return hostEl
}
