import { checkId, forward } from '../profile/http'
import type { ProfileHttpDeps } from '../profile/http'

export type DiscoveryHttpDeps = ProfileHttpDeps

/** A run asks several public feeds one after another, so it may take a few minutes. */
export const RUN_TIMEOUT_MS = 240_000

const MATCH_STATES = new Set(['new', 'kept', 'skipped', 'filtered'])

export const handleDiscovery = (
  request: Request,
  deps: DiscoveryHttpDeps = {},
) => forward(request, deps, { method: 'GET', path: '/internal/discovery' })

export const handleDiscoverySettings = (
  request: Request,
  deps: DiscoveryHttpDeps = {},
) =>
  forward(request, deps, {
    method: 'PUT',
    path: '/internal/discovery/settings',
    withBody: true,
  })

export const handleDiscoveryRun = (
  request: Request,
  deps: DiscoveryHttpDeps = {},
) =>
  forward(request, deps, {
    method: 'POST',
    path: '/internal/discovery/run',
    timeoutMs: RUN_TIMEOUT_MS,
  })

export const handleMatches = (
  request: Request,
  deps: DiscoveryHttpDeps = {},
) => {
  const state = new URL(request.url).searchParams.get('state')
  const query =
    state !== null && MATCH_STATES.has(state) ? `?state=${state}` : ''
  return forward(request, deps, {
    method: 'GET',
    path: `/internal/discovery/matches${query}`,
  })
}

export const handleMatchDecide = (
  request: Request,
  id: string,
  deps: DiscoveryHttpDeps = {},
) =>
  forward(
    request,
    deps,
    {
      method: 'PATCH',
      path: `/internal/discovery/matches/${id}`,
      withBody: true,
    },
    () => checkId(id),
  )
