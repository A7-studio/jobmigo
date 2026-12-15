import { ValidationFailedError } from '../errors'
import { assertPermission } from '../permissions'
import { forward } from '../profile/http'
import type { ProfileHttpDeps } from '../profile/http'

export type AdminHttpDeps = ProfileHttpDeps & {
  /** Resolve the caller and refuse unless they are staff who may read the overview. */
  requireStaff?: (headers: Headers) => Promise<{ id: string }>
}

/** The caller, only if their session is active staff with `overview.read`. */
async function staffOnly(headers: Headers): Promise<{ id: string }> {
  const { auth } = await import('#/lib/auth')
  const session = await auth.api.getSession({ headers })
  const staff = await assertPermission(session, 'overview.read')
  return { id: staff.userId }
}

/** The caller, only if their session is active staff who may manage job sources. */
async function jobSourcesOnly(headers: Headers): Promise<{ id: string }> {
  const { auth } = await import('#/lib/auth')
  const session = await auth.api.getSession({ headers })
  const staff = await assertPermission(session, 'jobs.write')
  return { id: staff.userId }
}

const MAX_DAYS = 365

/** Aggregates over the AI usage ledger for the last `days` days. Staff only; never any text. */
export const handleAiUsage = (request: Request, deps: AdminHttpDeps = {}) => {
  const raw = new URL(request.url).searchParams.get('days')
  const days = raw === null ? 30 : Number(raw)
  return forward(
    request,
    { ...deps, requireUser: deps.requireStaff ?? staffOnly },
    { method: 'GET', path: `/internal/admin/ai-usage?days=${days}` },
    () => {
      if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
        throw new ValidationFailedError()
      }
    },
  )
}

/** Search public Telegram job channels. Staff with `jobs.write` only; nothing is stored. */
export const handleTelegramSearch = (
  request: Request,
  deps: AdminHttpDeps = {},
) =>
  forward(
    request,
    { ...deps, requireUser: deps.requireStaff ?? jobSourcesOnly },
    {
      method: 'POST',
      path: '/internal/telegram/search',
      withBody: true,
      maxBytes: 16 * 1024,
      timeoutMs: 90_000,
    },
  )

/** What a fully used month on each plan costs at a paid model's price. Staff only. */
export const handlePlanCost = (request: Request, deps: AdminHttpDeps = {}) => {
  const raw = new URL(request.url).searchParams.get('days')
  const days = raw === null ? 30 : Number(raw)
  return forward(
    request,
    { ...deps, requireUser: deps.requireStaff ?? staffOnly },
    { method: 'GET', path: `/internal/admin/plan-cost?days=${days}` },
    () => {
      if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
        throw new ValidationFailedError()
      }
    },
  )
}

/** What the shared Google search key has spent this month. Staff only. */
export const handleSearchBudget = (
  request: Request,
  deps: AdminHttpDeps = {},
) =>
  forward(
    request,
    { ...deps, requireUser: deps.requireStaff ?? staffOnly },
    {
      method: 'GET',
      path: '/internal/admin/search-budget',
    },
  )

/** How many recruiter messages the caller sent and had answered. */
export const handleOutreachSummary = (
  request: Request,
  deps: AdminHttpDeps = {},
) =>
  forward(
    request,
    { ...deps, requireUser: deps.requireStaff ?? jobSourcesOnly },
    { method: 'GET', path: '/internal/jobs/outreach-summary' },
  )

/** The weekly targets: read them or save new ones. Staff with `jobs.write` only. */
export const handleTargets = (request: Request, deps: AdminHttpDeps = {}) =>
  forward(
    request,
    { ...deps, requireUser: deps.requireStaff ?? jobSourcesOnly },
    request.method === 'PUT'
      ? {
          method: 'PUT',
          path: '/internal/jobs/targets',
          withBody: true,
          maxBytes: 1024,
        }
      : { method: 'GET', path: '/internal/jobs/targets' },
  )

/** The messages the caller marked sent. Staff with `jobs.write` only. */
export const handleSentMessages = (
  request: Request,
  deps: AdminHttpDeps = {},
) =>
  forward(
    request,
    { ...deps, requireUser: deps.requireStaff ?? jobSourcesOnly },
    { method: 'GET', path: '/internal/jobs/sent-messages' },
  )
