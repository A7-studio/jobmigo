import { checkId, forward } from '../profile/http'
import type { ProfileHttpDeps } from '../profile/http'

export type DiscoveryHttpDeps = ProfileHttpDeps

/** A run asks several public feeds one after another, so it may take a few minutes. */
export const RUN_TIMEOUT_MS = 240_000

const MATCH_STATES = new Set(['new', 'kept', 'skipped', 'filtered', 'listed'])

/** The filters the browse list passes on; anything else is dropped here. */
const BROWSE_PARAMS = [
  'q',
  'reach',
  'source',
  'days',
  'workMode',
  'level',
  'jobType',
  'fit',
  'sort',
  'page',
  'size',
  'others',
  'place',
  'paid',
]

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

export const handleBrowse = (
  request: Request,
  deps: DiscoveryHttpDeps = {},
) => {
  const from = new URL(request.url).searchParams
  const to = new URLSearchParams()
  for (const name of BROWSE_PARAMS) {
    const value = from.get(name)
    if (value !== null && value !== '') to.set(name, value)
  }
  const query = to.toString()
  return forward(request, deps, {
    method: 'GET',
    path: `/internal/discovery/browse${query ? `?${query}` : ''}`,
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
