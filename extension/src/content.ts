import { waitFor } from './dom'
import type { Reply, Request } from './messages'
import { mountPanel } from './panel'
import { attachResume } from './resume'
import { siteFor } from './site'

const send = <T>(request: Request): Promise<Reply<T>> =>
  chrome.runtime.sendMessage(request) as Promise<Reply<T>>

async function main() {
  const site = siteFor(location.hostname)
  if (!site) return
  // Application forms render a moment after the page loads.
  const form = await waitFor(() => site.findForm(document), 10_000, 250)
  if (!form || document.getElementById('jobmigo-autofill')) return
  mountPanel(document, {
    send,
    host: location.hostname,
    url: site.jobUrl(location.href),
    questions: () => site.questions(document),
    fill: (data) => site.fillForm(document, data),
    resume: () =>
      attachResume(document, site.jobUrl(location.href), send, site),
  })
}

void main()
