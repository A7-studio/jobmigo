import { createApi } from './api'
import { BASE_URL } from './config'
import type { QueueRequest, Reply, Request, Start, Status } from './messages'
import { queueHandler } from './queue-background'

const KEY = 'token'
const getToken = async (): Promise<string | null> => {
  const stored = await chrome.storage.local.get(KEY)
  return typeof stored[KEY] === 'string' ? stored[KEY] : null
}
const api = createApi(BASE_URL, getToken)

const queue = APPLY_QUEUE ? queueHandler(api) : null

const fail = (code: string): Reply<never> => ({ ok: false, code })
const isQueue = (request: Request): request is QueueRequest =>
  request.type.startsWith('queue')

export async function handle(
  request: Request,
  tabId: number | null = null,
): Promise<Reply<unknown>> {
  if (APPLY_QUEUE && queue && isQueue(request)) {
    const result = await queue(request, tabId)
    return result.ok ? { ok: true, data: result.data } : fail(result.code)
  }
  switch (request.type) {
    case 'status': {
      if (!(await getToken())) {
        const data: Status = { connected: false, usage: null }
        return { ok: true, data }
      }
      const usage = await api.usage()
      if (!usage.ok && usage.code === 'unauthorized') {
        await chrome.storage.local.remove(KEY)
        return {
          ok: true,
          data: { connected: false, usage: null } satisfies Status,
        }
      }
      return {
        ok: true,
        data: {
          connected: true,
          usage: usage.ok ? usage.data : null,
        } satisfies Status,
      }
    }
    case 'connect': {
      const result = await api.exchange(request.code, 'Chrome')
      if (!result.ok) return fail(result.code)
      await chrome.storage.local.set({ [KEY]: result.data.token })
      return { ok: true, data: { connected: true } }
    }
    case 'disconnect':
      await chrome.storage.local.remove(KEY)
      if (APPLY_QUEUE) await queue?.({ type: 'queue-stop' }, null)
      return { ok: true, data: { connected: false } }
    case 'resume': {
      const result = await api.resume(request.url)
      return result.ok ? { ok: true, data: result.data } : fail(result.code)
    }
    case 'answer': {
      const result = await api.answer(request.url, request.question)
      return result.ok ? { ok: true, data: result.data } : fail(result.code)
    }
    case 'applied': {
      const result = await api.applied(request.url)
      return result.ok ? { ok: true, data: result.data } : fail(result.code)
    }
    case 'start': {
      // Count first: a refusal at the limit must stop the fill, not follow it.
      const counted = await api.countFill(request.host, request.jobId)
      if (!counted.ok) return fail(counted.code)
      const profile = await api.profile()
      if (!profile.ok) return fail(profile.code)
      return {
        ok: true,
        data: { ...profile.data, usage: counted.data } satisfies Start,
      }
    }
  }
  return fail('unexpected')
}

// Only this extension's own pages and content scripts can message the worker.
chrome.runtime.onMessage.addListener(
  (request: Request, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return false
    void handle(request, sender.tab?.id ?? null)
      .catch((): Reply<never> => fail('unexpected'))
      .then(sendResponse)
    return true
  },
)
