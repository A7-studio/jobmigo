import type { QueueView, Send } from './messages'
import { problem } from './queue-panel'
import type { Next, QueueJob } from './queue'

const $ = (id: string) => document.getElementById(id) as HTMLElement

/**
 * The queue in the popup (private build only), for forms the extension cannot fill: the
 * person still moves on from here. Returns what redraws it.
 */
export function queuePopup(send: Send): () => Promise<void> {
  let queued: QueueJob | null = null

  async function refresh() {
    const result = await send<QueueView>({ type: 'queue' })
    queued = result.ok ? result.data.current : null
    $('queue').hidden = queued === null
    $('queue-job').textContent = queued
      ? `${queued.title} at ${queued.company}`
      : ''
  }

  async function moveOn(applied: boolean) {
    if (!queued) return
    const buttons = $('queue').querySelectorAll('button')
    buttons.forEach((b) => (b.disabled = true))
    $('queue-problem').textContent = ''
    const result = await send<Next>({
      type: 'queue-next',
      jobId: queued.jobId,
      applied,
    })
    if (!result.ok) $('queue-problem').textContent = problem(result.code)
    buttons.forEach((b) => (b.disabled = false))
    if (result.ok) await refresh()
  }

  $('queue-applied').addEventListener('click', () => void moveOn(true))
  $('queue-skip').addEventListener('click', () => void moveOn(false))
  $('queue-stop').addEventListener('click', async () => {
    await send({ type: 'queue-stop' })
    await refresh()
  })
  return refresh
}
