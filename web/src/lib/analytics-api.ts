import type { Result } from './profile-api'

type Deps = { fetchFn?: typeof fetch }

const SAFE_CODE = /^[a-z][a-z_]{0,49}$/

export type OutreachSummary = { sent: number; replied: number }

/** How many recruiter messages were sent and answered. Staff only. */
export async function getOutreachSummary(
  deps: Deps = {},
): Promise<Result<OutreachSummary>> {
  const fetchFn = deps.fetchFn ?? fetch
  try {
    const response = await fetchFn('/api/admin/outreach-summary', {
      credentials: 'same-origin',
    })
    const body: unknown = await response.json().catch(() => null)
    if (response.ok && body !== null) {
      return { ok: true, data: body as OutreachSummary }
    }
    const raw = (body as { code?: unknown } | null)?.code
    const code =
      typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
    return { ok: false, code, message: 'Request failed.' }
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
}
