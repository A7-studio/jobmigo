import { describe, expect, it } from 'vitest'
import { NO_FILTERS } from '#/lib/discovery-view'
import {
  MAX_SAVED,
  loadSaved,
  persistSaved,
  savedWith,
} from '#/lib/saved-filters'

const memory = () => {
  const data = new Map<string, string>()
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  }
}

describe('saved filters', () => {
  it('saves under a name, newest first, replacing the same name', () => {
    let list = savedWith([], 'Nairobi fintech', {
      ...NO_FILTERS,
      place: 'kenya',
    })
    list = savedWith(list, 'Remote', { ...NO_FILTERS, workMode: 'remote' })
    list = savedWith(list, ' nairobi  FINTECH ', {
      ...NO_FILTERS,
      level: 'mid',
    })
    expect(list.map((s) => s.name)).toEqual(['nairobi FINTECH', 'Remote'])
    expect(list[0].filters.level).toBe('mid')
  })

  it('ignores an empty name and keeps only the most recent few', () => {
    expect(savedWith([], '   ', NO_FILTERS)).toEqual([])
    let list = savedWith([], 'x', NO_FILTERS)
    for (let i = 0; i < MAX_SAVED + 3; i++) {
      list = savedWith(list, `s${i}`, NO_FILTERS)
    }
    expect(list).toHaveLength(MAX_SAVED)
  })

  it('round-trips through a store and survives a damaged one', () => {
    const store = memory()
    const list = savedWith([], 'Kenya', { ...NO_FILTERS, place: 'kenya' })
    expect(persistSaved(list, store)).toBe(true)
    expect(loadSaved(store)[0].filters.place).toBe('kenya')
    store.setItem('jobmigo.saved-filters.v1', '{not json')
    expect(loadSaved(store)).toEqual([])
    expect(loadSaved(null)).toEqual([])
    expect(persistSaved(list, null)).toBe(false)
  })

  it('fills filters added later with "any" for older saves', () => {
    const store = memory()
    store.setItem(
      'jobmigo.saved-filters.v1',
      JSON.stringify([{ name: 'Old', filters: { query: 'flutter' } }]),
    )
    const [old] = loadSaved(store)
    expect(old.filters.query).toBe('flutter')
    expect(old.filters.place).toBe('any')
  })
})
