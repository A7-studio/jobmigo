import { describe, expect, it } from 'vitest'
import type { Match } from '#/lib/discovery-api'
import type { Job, KitContent } from '#/lib/jobs-api'
import type { PreparationItem } from '#/lib/prepare-api'
import {
  arrange,
  decidedToday,
  keepDecided,
  keepList,
  keptList,
  newsJobs,
  noNews,
  todayCards,
} from '#/lib/today'
import { answersFor, letterText, questionsFor } from '#/lib/answers'
import type { ApplicationDetails } from '#/lib/extension-api'

const NOW = new Date(2026, 11, 30, 9)
const job = (id: string, more: Partial<Job> = {}) =>
  ({
    id,
    status: 'saved',
    stage: 'saved',
    followUpOn: null,
    appliedAt: null,
    repliedAt: null,
    outcome: null,
    ...more,
  }) as Job
const prepared = (
  jobId: string,
  status: PreparationItem['status'],
  toFix = 0,
) => ({ jobId, status, toFix, updatedAt: '2026-12-30' }) as PreparationItem
const none = { preparations: [], matches: [], decided: 0, opened: [] }
const match = (id: string, score: number) =>
  ({ id, score, foundAt: '2026-12-30T00:00:00Z', postedAt: null }) as Match

describe('the Today cards', () => {
  it('puts ready CVs first, then news, choices and matches', () => {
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
        opened: [],
      },
      NOW,
    )
    expect(cards.map((c) => c.key)).toEqual([
      'ready:a',
      'news',
      'decide:b',
      'match:m',
    ])
  })

  it('stops offering matches once today has had its three', () => {
    const matches = [1, 2, 3, 4, 5].map((n) => match(`m${n}`, n * 10))
    const count = (decided: number) =>
      todayCards(
        { jobs: [], preparations: [], matches, decided, opened: [] },
        NOW,
      ).length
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
  })

  it('puts a CV with nothing left to fix first', () => {
    const cards = todayCards(
      {
        ...none,
        jobs: [job('a'), job('b')],
        preparations: [prepared('a', 'ready', 2), prepared('b', 'ready')],
      },
      NOW,
    )
    expect(cards.map((c) => c.key)).toEqual(['ready:b', 'ready:a'])
  })

  it('asks about an opened job first, once, until it is applied to', () => {
    const input = {
      ...none,
      jobs: [job('a'), job('done', { stage: 'applied' })],
      preparations: [prepared('a', 'ready')],
      opened: ['a', 'done', 'gone'],
    }
    expect(todayCards(input, NOW).map((c) => c.key)).toEqual(['sent:a'])
  })

  it('asks for news about all jobs at once, and only when one is due', () => {
    const applied = (id: string, more: Partial<Job>) =>
      job(id, { stage: 'applied', ...more })
    const quiet = [
      applied('soon', { followUpOn: '2027-01-01' }),
      applied('later', { followUpOn: '2027-01-09' }),
      applied('new', { appliedAt: '2026-12-29T09:00:00' }),
      applied('no', { followUpOn: '2026-12-10', outcome: 'rejected' }),
      applied('answered', {
        appliedAt: '2026-12-01T09:00:00',
        repliedAt: '2026-12-05T09:00:00',
      }),
      applied('hidden', { followUpOn: '2026-12-10', status: 'dismissed' }),
    ]
    expect(newsJobs(quiet, NOW)).toEqual([])
    const due = [
      ...quiet,
      applied('due', { followUpOn: '2026-12-30' }),
      // Applied long ago with no day set: it is not forgotten.
      applied('old', { appliedAt: '2026-12-10T09:00:00' }),
    ]
    expect(newsJobs(due, NOW).map((j) => j.id)).toEqual(['old', 'due', 'soon'])
  })

  it('asks again in a week, and closes a job nobody answered in a month', () => {
    const at = (appliedAt: string, more: Partial<Job> = {}) =>
      noNews(job('x', { stage: 'applied', appliedAt, ...more }), NOW)
    expect(at('2026-12-20T09:00:00')).toEqual({ followUpOn: '2027-01-06' })
    expect(at('2026-11-20T09:00:00')).toEqual({
      stage: 'closed',
      outcome: 'no_response',
      followUpOn: null,
    })
    // Interviewing, or told to check back later: never closed by silence.
    for (const more of [
      { stage: 'interviewing' },
      { outcome: 'not_now' },
    ] as Partial<Job>[]) {
      expect(at('2026-11-20T09:00:00', more)).toEqual({
        followUpOn: '2027-01-06',
      })
    }
  })

  it('brings back work that stopped', () => {
    const cards = todayCards(
      {
        ...none,
        jobs: [job('f'), job('p')],
        preparations: [prepared('f', 'failed'), prepared('p', 'needs_profile')],
      },
      NOW,
    )
    expect(cards.map((c) => c.key)).toEqual(['stuck:f', 'stuck:p'])
  })

  it('shows put-off cards last, in the order they were put off', () => {
    const cards = todayCards(
      {
        ...none,
        jobs: ['a', 'b', 'c'].map((id) => job(id)),
        preparations: ['a', 'b', 'c'].map((id) => prepared(id, 'ready')),
      },
      NOW,
    )
    expect(arrange(cards, ['ready:b', 'ready:a']).map((c) => c.key)).toEqual([
      'ready:c',
      'ready:b',
      'ready:a',
    ])
  })

  it('puts the job picked under My jobs first, until it is put off', () => {
    const cards = todayCards(
      {
        ...none,
        jobs: ['a', 'b', 'c'].map((id) => job(id)),
        preparations: ['a', 'b', 'c'].map((id) => prepared(id, 'ready')),
      },
      NOW,
    )
    const order = (later: string[]) =>
      arrange(cards, later, 'c').map((c) => c.key)
    expect(order([])).toEqual(['ready:c', 'ready:a', 'ready:b'])
    expect(order(['ready:c'])).toEqual(['ready:a', 'ready:b', 'ready:c'])
  })

  it('remembers opened jobs and asked questions apart, and survives a broken store', () => {
    const kept = new Map<string, string>()
    const storage = {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, text: string) => void kept.set(key, text),
    }
    keepList(storage, 'opened', ['a', 'b'])
    keepList(storage, 'asked', ['q'])
    expect(keptList(storage, 'opened')).toEqual(['a', 'b'])
    expect(keptList(storage, 'asked')).toEqual(['q'])
    kept.set('jobmigo.opened', '{"not":"a list"}')
    expect(keptList(storage, 'opened')).toEqual([])
  })
})

describe('the answers to copy', () => {
  const saved = {
    phone: '+254 700 000 000',
    noticePeriod: ' ',
    linkedinUrl: 'https://linkedin.com/in/x',
  } as ApplicationDetails

  it('lists what is saved, and asks only for what is not', () => {
    expect(answersFor(saved).map((r) => r.key)).toEqual([
      'phone',
      'linkedinUrl',
    ])
    expect(questionsFor(saved).map((q) => q.key)).toEqual([
      'noticePeriod',
      'salaryExpectation',
    ])
  })

  it('writes the letter as plain text, and gives nothing for a CV', () => {
    const letter = {
      docType: 'letter',
      paragraphs: [{ text: 'Hello.' }, { text: ' ' }, { text: 'Bye.' }],
    } as unknown as KitContent
    expect(letterText(letter)).toBe('Hello.\n\nBye.')
    expect(letterText({ docType: 'cv' } as unknown as KitContent)).toBeNull()
  })
})
