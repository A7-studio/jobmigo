import { call } from './ai-training-api'
import type { Kit } from './sign-up-kit'

type Deps = { fetchFn?: typeof fetch }

const PATH = '/api/admin/sign-up-kit'

export type StoredKit = { kit: Kit; updatedAt: string | null }

export const getKit = (deps: Deps = {}) =>
  call<StoredKit>(PATH, 'GET', undefined, deps)

export const saveKit = (kit: Kit, deps: Deps = {}) =>
  call<StoredKit>(PATH, 'PUT', kit, deps)
