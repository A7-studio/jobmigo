import { describe, expect, it } from 'vitest'
import type { TelegramPost } from '#/lib/telegram-api'
import {
  checkSearch,
  firstHandle,
  guessCompany,
  jobDraft,
  parseChannels,
  parseKeywords,
  whenPosted,
} from '#/lib/telegram-view'

const post = (over: Partial<TelegramPost> = {}): TelegramPost => ({
  channel: 'web3_jobs',
  postId: 1,
  url: 'https://t.me/web3_jobs/1',
  postedAt: '2026-11-12T10:00:00Z',
  title: 'Solidity Developer (Remote)',
  text: 'Solidity Developer (Remote)\nCompany: Acme Labs\nApply @amy_hr',
  matched: ['solidity'],
  people: [
    { kind: 'email', value: 'jobs@acme.io', link: 'mailto:jobs@acme.io' },
    { kind: 'telegram', value: '@amy_hr', link: 'https://t.me/amy_hr' },
  ],
  ...over,
})

describe('telegram view', () => {
  it('reads channel names however they were typed, and says which are wrong', () => {
    expect(
      parseChannels(
        '@web3_jobs, t.me/s/remote_work\nhttps://t.me/web3_jobs/12\nnope!',
      ),
    ).toEqual({ names: ['web3_jobs', 'remote_work'], bad: ['nope!'] })
  })

  it('splits words and drops repeats and one-letter bits', () => {
    expect(parseKeywords('Web3, remote\n web3 ,a, solidity dev')).toEqual([
      'Web3',
      'remote',
      'solidity dev',
    ])
  })

  it('checks the search before it is sent', () => {
    expect(checkSearch('web3_jobs', 'web3')).toEqual({
      ok: true,
      channels: ['web3_jobs'],
      keywords: ['web3'],
    })
    for (const [c, k] of [
      ['', 'web3'],
      ['web3_jobs', ''],
      ['../etc', 'web3'],
      [Array.from({ length: 21 }, (_, i) => `chan_${i}x`).join('\n'), 'web3'],
      ['web3_jobs', Array.from({ length: 9 }, (_, i) => `word${i}`).join(',')],
    ] as const) {
      expect(checkSearch(c, k).ok).toBe(false)
    }
  })

  it('guesses a company only when the post says one', () => {
    expect(guessCompany('Company: Acme Labs\nmore')).toBe('Acme Labs')
    expect(guessCompany('We are hiring at Acme. Apply now')).toBe('Acme')
    expect(guessCompany('Great web3 job, DM me')).toBe('')
  })

  it('drafts the job from the post and picks the first Telegram handle', () => {
    expect(jobDraft(post())).toEqual({
      title: 'Solidity Developer (Remote)',
      company: 'Acme Labs',
      text: post().text,
      url: 'https://t.me/web3_jobs/1',
    })
    expect(firstHandle(post())).toEqual({
      name: '@amy_hr',
      link: 'https://t.me/amy_hr',
    })
    expect(firstHandle(post({ people: [] }))).toBeNull()
  })

  it('says how old a post is', () => {
    const now = new Date('2026-11-14T12:00:00Z')
    expect(whenPosted(null, now)).toBe('')
    expect(whenPosted('2026-11-14T08:00:00Z', now)).toBe('today')
    expect(whenPosted('2026-11-13T08:00:00Z', now)).toBe('yesterday')
    expect(whenPosted('2026-11-09T08:00:00Z', now)).toBe('5 days ago')
  })
})
