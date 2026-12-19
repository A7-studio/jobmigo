import { waitFor } from './dom'
import type { Reply, Request } from './messages'
import { mountPanel } from './panel'
import { readQueue } from './queue-panel'
import { attachResume } from './resume'
import { siteFor } from './site'

const send = <T>(request: Request): Promise<Reply<T>> =>
  chrome.runtime.sendMessage(request) as Promise<Reply<T>>

async function main() {
  const site = siteFor(location.hostname)
  if (!site) return
  const applying = APPLY_QUEUE ? await readQueue(send) : null
  // Application forms render a moment after the page loads.
  const wait = applying?.waitMs ?? 10_000
  const form = await waitFor(() => site.findForm(document), wait, 250)
  if (document.getElementById('jobmigo-autofill')) return
  if (!form) {
    applying?.noForm(document)
    return
  }
  const url = site.jobUrl(location.href)
  mountPanel(document, {
    send,
    host: location.hostname,
    url,
    known: applying?.known(document, url, location.href),
    questions: () => site.questions(document),
    fill: (data) => site.fillForm(document, data),
    resume: () => attachResume(document, url, send, site),
  })
}

void main()
