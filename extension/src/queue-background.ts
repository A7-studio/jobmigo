import type { Api, ApiResult } from './api'
import type { QueueRequest, QueueView } from './messages'
import { EMPTY, createQueue } from './queue'
import type { QueueJob, QueueState } from './queue'

// Kept for this browser session only, and never readable from a page.
const KEY = 'queue'

/** The queue's side of the background worker (private build only). */
export function queueHandler(api: Api) {
  const load = async (): Promise<QueueState> => {
    const stored = await chrome.storage.session.get(KEY)
    return (stored[KEY] as QueueState | undefined) ?? EMPTY
  }
  const queue = createQueue({
    load,
    save: (state) => chrome.storage.session.set({ [KEY]: state }),
    list: () => api.call<QueueJob[]>('/api/extension/apply-queue'),
    link: (jobId, url) =>
      api.call('/api/extension/apply-link', {
        method: 'POST',
        body: JSON.stringify({ jobId, url }),
      }),
    applied: api.applied,
    open: async (url, tabId) => {
      await (tabId === null
        ? chrome.tabs.create({ url })
        : chrome.tabs.update(tabId, { url }))
    },
  })

  return async (
    request: QueueRequest,
    tabId: number | null,
  ): Promise<ApiResult<unknown>> => {
    switch (request.type) {
      case 'queue': {
        const state = await load()
        const data: QueueView = {
          current: state.current,
          filledHere: tabId !== null && state.tabId === tabId,
        }
        return { ok: true, data }
      }
      case 'queue-start':
        return queue.start(request.jobId)
      case 'queue-link':
        return queue.link(request.jobId, request.url, tabId)
      case 'queue-next':
        return queue.next(request.jobId, request.applied, tabId)
      case 'queue-stop':
        await queue.stop()
        return { ok: true, data: null }
    }
  }
}
