import { fillForm, findForm, isGreenhouseHost } from './adapters/greenhouse'
import { waitFor } from './dom'
import type { Reply, Request } from './messages'
import { mountPanel } from './panel'
import { attachResume } from './resume'

const send = <T>(request: Request): Promise<Reply<T>> =>
  chrome.runtime.sendMessage(request) as Promise<Reply<T>>

async function main() {
  if (!isGreenhouseHost(location.hostname)) return
  // Application forms render a moment after the page loads.
  const form = await waitFor(() => findForm(document), 10_000, 250)
  if (!form || document.getElementById('jobmigo-autofill')) return
  mountPanel(document, {
    send,
    host: location.hostname,
    url: location.href,
    fill: (data) => fillForm(document, data),
    resume: () => attachResume(document, location.href, send),
  })
}

void main()
