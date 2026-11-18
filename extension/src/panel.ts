import { problemText } from './api'
import type { Send, Start } from './messages'
import { SKIP_TEXT } from './types'
import type { FillData, FillReport } from './types'

export type PanelDeps = {
  send: Send
  host: string
  fill: (data: FillData) => Promise<FillReport>
}

const CSS = `
:host{all:initial}
.box{position:fixed;right:16px;bottom:16px;z-index:2147483647;width:320px;max-height:70vh;overflow:auto;
 font:14px/1.4 system-ui,sans-serif;color:#1d1d1f;background:#fff;border:1px solid #d0d0d5;border-radius:14px;
 box-shadow:0 8px 30px rgba(0,0,0,.18);padding:14px}
h2{margin:0 0 4px;font-size:15px}p{margin:4px 0}.muted{color:#5b5b63;font-size:13px}
button{font:inherit;font-weight:700;min-height:40px;border-radius:999px;border:1px solid #1f6f5b;background:#1f6f5b;color:#fff;padding:0 16px;cursor:pointer}
button.quiet{background:#fff;color:#1d1d1f;border-color:#c4c4cc}button:disabled{opacity:.6;cursor:default}
ul{margin:6px 0 0;padding-left:18px}li{margin:2px 0}.row{display:flex;gap:8px;margin-top:10px}
`

/** Make an element with text; text goes in as text, never as markup. */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
  className = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

/**
 * The small panel on an application form. It offers one action, Fill, and then shows
 * exactly what was filled and what was left for the person. It never submits anything.
 */
export function mountPanel(doc: Document, deps: PanelDeps): HTMLElement {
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

  async function run(button: HTMLButtonElement) {
    button.disabled = true
    button.textContent = 'Filling…'
    const started = await deps.send<Start>({ type: 'start', host: deps.host })
    if (!started.ok) return home(problemText(started.code))
    const report = await deps.fill({
      account: started.data.account,
      details: started.data.details,
    })
    done(report, started.data.usage.left)
  }

  function done(report: FillReport, left: number) {
    const items: Node[] = [
      el('h2', `Filled ${report.filled.length} fields`),
      el('p', 'Check every field, then submit the form yourself.', 'muted'),
    ]
    if (report.skipped.length > 0) {
      items.push(el('p', `Left for you (${report.skipped.length}):`))
      const list = el('ul')
      for (const skipped of report.skipped) {
        list.append(el('li', `${skipped.label}: ${SKIP_TEXT[skipped.reason]}`))
      }
      items.push(list)
    }
    items.push(el('p', `${left} autofills left this period.`, 'muted'))
    const closeButton = el('button', 'Close', 'quiet')
    closeButton.addEventListener('click', close)
    const row = el('div', '', 'row')
    row.append(closeButton)
    items.push(row)
    show(...items)
  }

  home()
  return hostEl
}
