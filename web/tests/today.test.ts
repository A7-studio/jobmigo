import { describe, expect, it } from 'vitest'
import type { Match } from '#/lib/discovery-api'
import type { Job } from '#/lib/jobs-api'
import type { PreparationItem } from '#/lib/prepare-api'
import {
  decidedToday,
  keepDecided,
  needsYouLine,
  todayCards,
} from '#/lib/today'

const NOW = new Date(2026, 11, 30, 9)
const job = (id: string, more: Partial<Job> = {}) =>
  ({
    id,
    status: 'saved',
    stage: 'saved',
    followUpOn: null,
    repliedAt: null,
    outcome: null,
    ...more,
  }) as Job
const prepared = (jobId: string, status: PreparationItem['status']) =>
  ({ jobId, status, updatedAt: '2026-12-30' }) as PreparationItem
const match = (id: string, score: number) =>
  ({ id, score, foundAt: '2026-12-30T00:00:00Z', postedAt: null }) as Match

describe('the Today cards', () => {
  it('puts due follow-ups first, then ready work, questions and matches', () => {
    const cards = todayCards(
      {
        jobs: [
          job('a'),
          job('b'),
          job('f', { stage: 'applied', followUpOn: '2026-12-28' }),
          job('later', { stage: 'applied', followUpOn: '2027-01-09' }),
          job('sent', { stage: 'applied' }),
        ],
        preparations: [
          prepared('b', 'needs_decision'),
          prepared('a', 'ready'),
          prepared('sent', 'ready'),
          prepared('gone', 'ready'),
        ],
        matches: [match('m', 80)],
        decided: 0,
      },
      NOW,
    )
    expect(cards.map((c) => c.key)).toEqual([
      'follow:f',
      'ready:a',
      'needs_decision:b',
      'match:m',
    ])
  })

  it('stops offering matches once today has had its three', () => {
    const matches = [1, 2, 3, 4, 5].map((n) => match(`m${n}`, n * 10))
    const count = (decided: number) =>
      todayCards({ jobs: [], preparations: [], matches, decided }, NOW).length
    expect([count(0), count(2), count(3), count(9)]).toEqual([3, 1, 0, 0])
  })

  it('counts the matches answered today only', () => {
    let kept: string | null = null
    const storage = {
      getItem: () => kept,
      setItem: (_: string, value: string) => {
        kept = value
      },
    }
    keepDecided(storage, 2, NOW)
    expect(decidedToday(storage, NOW)).toBe(2)
    expect(decidedToday(storage, new Date(2026, 11, 31))).toBe(0)
    expect(needsYouLine(1)).toBe('1 thing needs you today.')
  })
})
