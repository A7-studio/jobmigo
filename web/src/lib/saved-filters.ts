/** Searches a person saved on this device: a name and the filters it sets. */

import { NO_FILTERS } from './discovery-view'
import type { Filters } from './discovery-view'

export type SavedFilter = { name: string; filters: Filters }

const KEY = 'jobmigo.saved-filters.v1'
export const MAX_SAVED = 8

type Store = Pick<Storage, 'getItem' | 'setItem'>

const browserStore = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

const isFilter = (value: unknown): value is SavedFilter => {
  if (typeof value !== 'object' || value === null) return false
  const v = value as { name?: unknown; filters?: unknown }
  return (
    typeof v.name === 'string' &&
    v.name.trim() !== '' &&
    typeof v.filters === 'object' &&
    v.filters !== null
  )
}

/** The saved searches. A missing, blocked or damaged store is an empty list. */
export function loadSaved(store: Store | null = browserStore()): SavedFilter[] {
  try {
    const raw = store?.getItem(KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(isFilter)
      .slice(0, MAX_SAVED)
      .map((s) => ({
        name: s.name.trim().slice(0, 40),
        // New filter fields added later fall back to "any" for older saves.
        filters: { ...NO_FILTERS, ...s.filters },
      }))
  } catch {
    return []
  }
}

/** Save under a name, replacing one of the same name. Returns the new list. */
export function savedWith(
  list: readonly SavedFilter[],
  name: string,
  filters: Filters,
): SavedFilter[] {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, 40)
  if (clean === '') return [...list]
  const rest = list.filter((s) => s.name.toLowerCase() !== clean.toLowerCase())
  return [{ name: clean, filters }, ...rest].slice(0, MAX_SAVED)
}

export function persistSaved(
  list: readonly SavedFilter[],
  store: Store | null = browserStore(),
): boolean {
  try {
    store?.setItem(KEY, JSON.stringify(list))
    return store !== null
  } catch {
    return false
  }
}
