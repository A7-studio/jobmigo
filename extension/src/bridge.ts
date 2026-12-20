import type { Reply, Request } from './messages'
import type { Next } from './queue'

/**
 * Runs on the Jobmigo site only (private build). Lets the Apply page see the extension is
 * here and ask it to open one job. It takes a job id and nothing else from the page.
 */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

const say = (message: { type: string; code?: string }) =>
  window.postMessage(
    { source: 'jobmigo-extension', ...message },
    window.location.origin,
  )

window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return
  const data = event.data as {
    source?: unknown
    type?: unknown
    jobId?: unknown
  } | null
  if (data?.source !== 'jobmigo-page') return
  if (data.type === 'hello') say({ type: 'ready' })
  if (data.type === 'start' && typeof data.jobId === 'string') {
    if (!UUID.test(data.jobId))
      return say({ type: 'failed', code: 'not_found' })
    const request: Request = { type: 'queue-start', jobId: data.jobId }
    void (chrome.runtime.sendMessage(request) as Promise<Reply<Next>>)
      .then((reply) =>
        say(
          reply.ok ? { type: 'started' } : { type: 'failed', code: reply.code },
        ),
      )
      .catch(() => say({ type: 'failed', code: 'unexpected' }))
  }
})
say({ type: 'ready' })
