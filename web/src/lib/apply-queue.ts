import { call } from './profile-api'
import type { Deps } from './profile-api'
import type { FitBand } from './jobs-api'

/** One job with a CV made for it, not applied to yet. */
export type QueueItem = {
  jobId: string
  title: string
  company: string
  location: string | null
  url: string
  band: FitBand | null
  /** The CV still has statements to fix, so it cannot be attached. */
  fixFirst: boolean
}

export const getApplyQueue = (deps: Deps = {}) =>
  call<QueueItem[]>('/api/apply-queue', { method: 'GET' }, deps)

/** Whether to show the queue at all. The server checks again on every call. */
export const mayUseApplyQueue = (me: {
  staff: { permissions: string[] } | null
}): boolean => me.staff?.permissions.includes('apply_queue.use') === true

/** The jobs that can be opened now, in order. */
export const startable = (items: QueueItem[]) =>
  items.filter((item) => !item.fixFirst)

export const readyLine = (count: number) =>
  count === 1 ? '1 job ready to apply' : `${count} jobs ready to apply`

type FromExtension = { source: string; type: string; code?: string }

const heard = (event: MessageEvent): FromExtension | null => {
  if (event.source !== window || event.origin !== window.location.origin) {
    return null
  }
  const data = event.data as Partial<FromExtension> | null
  return data?.source === 'jobmigo-extension' && typeof data.type === 'string'
    ? (data as FromExtension)
    : null
}

const say = (message: Record<string, unknown>) =>
  window.postMessage(
    { source: 'jobmigo-page', ...message },
    window.location.origin,
  )

/** Calls `onReady` once the private extension build answers. Returns a stop function. */
export function listenForExtension(onReady: () => void): () => void {
  const listen = (event: MessageEvent) => {
    if (heard(event)?.type === 'ready') onReady()
  }
  window.addEventListener('message', listen)
  say({ type: 'hello' })
  return () => window.removeEventListener('message', listen)
}

/** Ask the extension to open a job and remember it. Resolves to null, or what went wrong. */
export function startInExtension(
  jobId: string,
  waitMs = 15_000,
): Promise<string | null> {
  return new Promise((resolve) => {
    const finish = (problem: string | null) => {
      window.clearTimeout(timer)
      window.removeEventListener('message', listen)
      resolve(problem)
    }
    const listen = (event: MessageEvent) => {
      const message = heard(event)
      if (message?.type === 'started') finish(null)
      if (message?.type === 'failed') finish(message.code ?? 'unexpected')
    }
    const timer = window.setTimeout(() => finish('no_answer'), waitMs)
    window.addEventListener('message', listen)
    say({ type: 'start', jobId })
  })
}

export function startProblem(code: string): string {
  switch (code) {
    case 'not_connected':
    case 'unauthorized':
      return 'Connect the extension to your account in Me, under Fill in forms for me, then try again.'
    case 'not_found':
      return 'The extension is connected to an account that cannot use the queue, or this job has left it. Reload the page.'
    case 'no_answer':
      return 'The extension did not answer. Reload this page and try again.'
    default:
      return 'The extension could not open the job. Try again.'
  }
}
