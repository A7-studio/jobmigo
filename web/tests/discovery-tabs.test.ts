import { describe, expect, it } from 'vitest'
import { browseQuery, emptyState } from '#/lib/discovery-tabs'
import { NO_FILTERS } from '#/lib/discovery-view'

const counts = { foryou: 0, all: 7, kept: 1, hidden: 0 }

describe('an empty tab', () => {
  it('points to the tabs where the search did find jobs', () => {
    const note = emptyState('foryou', counts, true, 'Software Engineer')
    expect(note.title).toBe('No jobs in For you match “Software Engineer”')
    expect(note.jump).toEqual(['all', 'kept'])
  })

  it('says you are caught up when All jobs still has jobs', () => {
    const note = emptyState('foryou', counts, false, '')
    expect(note.title).toBe('You are all caught up')
    expect(note.jump).toEqual(['all'])
  })

  it('asks for a search only when there are no jobs at all', () => {
    const none = { foryou: 0, all: 0, kept: 0, hidden: 0 }
    const note = emptyState('foryou', none, false, '')
    expect(note.title).toBe('No jobs yet')
    expect(note.jump).toEqual([])
  })
})

describe('the All jobs request', () => {
  it('sends only the filters that are set', () => {
    expect(browseQuery(NO_FILTERS, 1, false)).toMatchObject({
      sort: 'foryou',
      page: 1,
    })
    const q = browseQuery(
      {
        ...NO_FILTERS,
        query: ' react ',
        place: 'kenya',
        paid: true,
        sort: 'best',
      },
      2,
      true,
    )
    expect(q).toMatchObject({
      q: 'react',
      place: 'kenya',
      paid: true,
      sort: 'fit',
      others: true,
      page: 2,
    })
    expect(q.fit).toBeUndefined()
  })
})
