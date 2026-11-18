import { createApi } from './api'
import { BASE_URL } from './config'
import type { Reply, Request, Start, Status } from './messages'

const KEY = 'token'
const getToken = async (): Promise<string | null> => {
  const stored = await chrome.storage.local.get(KEY)
  return typeof stored[KEY] === 'string' ? stored[KEY] : null
}
const api = createApi(BASE_URL, getToken)

const fail = (code: string): Reply<never> => ({ ok: false, code })

export async function handle(request: Request): Promise<Reply<unknown>> {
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
      const counted = await api.countFill(request.host)
      if (!counted.ok) return fail(counted.code)
      const profile = await api.profile()
      if (!profile.ok) return fail(profile.code)
      return {
        ok: true,
        data: { ...profile.data, usage: counted.data } satisfies Start,
      }
    }
  }
}

// Only this extension's own pages and content scripts can message the worker.
chrome.runtime.onMessage.addListener(
  (request: Request, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return false
    void handle(request)
      .catch((): Reply<never> => fail('unexpected'))
      .then(sendResponse)
    return true
  },
)
