import type { Details } from './types'

export type ProfileResponse = {
  account: { name: string | null; email: string }
  details: Partial<Details>
  usage: Usage
}
export type ResumeResponse = {
  matched: boolean
  company?: string | null
  title?: string | null
  hasCv?: boolean
  file?: { filename: string; contentType: string; data: string } | null
}
export type AppliedResponse = {
  matched: boolean
  already?: boolean
  company?: string | null
  title?: string | null
}
export type AnswerResponse = {
  matched: boolean
  text?: string
  sources?: { label: string; kind: string }[]
  flags?: string[]
  numbers?: string[]
}
export type Usage = { plan: string; used: number; limit: number; left: number }

export type ApiResult<T> =
  { ok: true; data: T } | { ok: false; code: string; status: number }

type Fetch = (url: string, init: RequestInit) => Promise<Response>

/**
 * One small client for the Jobmigo API. A failure is a result, never a throw, and the
 * token is sent only to the Jobmigo address the extension was built for.
 */
export function createApi(
  base: string,
  getToken: () => Promise<string | null>,
  fetchFn: Fetch = (url, init) => fetch(url, init),
) {
  async function call<T>(
    path: string,
    init: RequestInit = {},
    auth = true,
  ): Promise<ApiResult<T>> {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    }
    if (auth) {
      const token = await getToken()
      if (!token) return { ok: false, code: 'not_connected', status: 401 }
      headers.authorization = `Bearer ${token}`
    }
    let response: Response
    try {
      response = await fetchFn(`${base}${path}`, { ...init, headers })
    } catch {
      return { ok: false, code: 'network', status: 0 }
    }
    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      // an empty or non-JSON body
    }
    if (response.ok) return { ok: true, data: body as T }
    const raw = (body as { code?: unknown } | null)?.code
    const code =
      typeof raw === 'string' && /^[a-z][a-z_]{0,49}$/.test(raw)
        ? raw
        : 'unexpected'
    return { ok: false, code, status: response.status }
  }

  return {
    call,
    exchange: (code: string, label: string) =>
      call<{ token: string }>(
        '/api/extension/token',
        { method: 'POST', body: JSON.stringify({ code, label }) },
        false,
      ),
    profile: () => call<ProfileResponse>('/api/extension/profile'),
    usage: () => call<Usage>('/api/extension/usage'),
    resume: (url: string) =>
      call<ResumeResponse>('/api/extension/resume', {
        method: 'POST',
        body: JSON.stringify({ url }),
      }),
    applied: (url: string) =>
      call<AppliedResponse>('/api/extension/applied', {
        method: 'POST',
        body: JSON.stringify({ url }),
      }),
    answer: (url: string, question: string) =>
      call<AnswerResponse>('/api/extension/answer', {
        method: 'POST',
        body: JSON.stringify({ url, question }),
      }),
    countFill: (host: string, jobId?: string) =>
      call<Usage>('/api/extension/fills', {
        method: 'POST',
        body: JSON.stringify(jobId ? { host, jobId } : { host }),
      }),
  }
}

export type Api = ReturnType<typeof createApi>

/** What to tell the person for each failure. */
export function problemText(code: string): string {
  switch (code) {
    case 'not_connected':
    case 'unauthorized':
      return 'Connect the extension to your Jobmigo account first.'
    case 'quota_reached':
      return 'You have used this period’s autofills. Plan and billing in Jobmigo shows when it renews.'
    case 'plan_required':
      return 'Attaching your CV is part of a paid pass.'
    case 'no_confirmed_profile':
      return 'Confirm some of your profile in Jobmigo first.'
    case 'network':
      return 'Could not reach Jobmigo. Check your connection and try again.'
    case 'validation_failed':
      return 'That code is not valid or has expired. Make a new one in Jobmigo.'
    case 'too_many_requests':
      return 'Too many attempts. Wait a few minutes and try again.'
    default:
      return 'Something went wrong. Try again.'
  }
}
