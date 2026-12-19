import { problemText } from './api'
import type { Reply, Request, Status } from './messages'
import { queuePopup } from './queue-popup'

const send = <T>(request: Request): Promise<Reply<T>> =>
  chrome.runtime.sendMessage(request) as Promise<Reply<T>>

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T

const refreshQueue = APPLY_QUEUE ? queuePopup(send) : null

function render(status: Status) {
  $('connected').hidden = !status.connected
  $('connect').hidden = status.connected
  if (status.connected) {
    $('usage').textContent = status.usage
      ? `${status.usage.left} of ${status.usage.limit} autofills left this period.`
      : ''
  }
}

async function refresh() {
  const result = await send<Status>({ type: 'status' })
  render(result.ok ? result.data : { connected: false, usage: null })
  if (APPLY_QUEUE) await refreshQueue?.()
}

$('connect-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const code = $<HTMLInputElement>('code').value.trim()
  $('problem').textContent = ''
  const result = await send({ type: 'connect', code })
  if (!result.ok) {
    $('problem').textContent = problemText(result.code)
    return
  }
  $<HTMLInputElement>('code').value = ''
  await refresh()
})

$('disconnect').addEventListener('click', async () => {
  await send({ type: 'disconnect' })
  await refresh()
})

void refresh()
