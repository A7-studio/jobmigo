import { describe, expect, it } from 'vitest'
import type { DiscoverySettings } from '#/lib/discovery-api'
import {
  checkSettings,
  discoveryCopy,
  KENYA_BOARDS,
  fitWords,
  looksFor,
  parseList,
  postedNote,
  setCloseTitle,
} from '#/lib/discovery-view'

const settings: DiscoverySettings = {
  enabled: true,
  runHour: 7,
  timezone: 'Africa/Nairobi',
  sources: ['remotive'],
  boards: [],
  extraTerms: [],
  maxAgeDays: 14,
  openToRelocating: false,
  skippedTitles: [],
}

describe('discovery view', () => {
  it('says how well a match fits in words', () => {
    expect(fitWords(80)).toBe('Strong match')
    expect(fitWords(55)).toBe('Good match')
    expect(fitWords(35)).toBe('Possible match')
    expect(fitWords(0)).toBe('Not in your roles')
  })

  it('words how old a posting is, or says nothing without a date', () => {
    const now = new Date('2026-11-12T12:00:00')
    expect(postedNote(null, now)).toBeNull()
    expect(postedNote('not a date', now)).toBeNull()
    expect(postedNote('2026-11-12T08:00:00', now)).toBe('Posted today')
    expect(postedNote('2026-11-11T08:00:00', now)).toBe('Posted yesterday')
    expect(postedNote('2026-11-07T08:00:00', now)).toBe('Posted 5 days ago')
  })

  it('splits a typed list on commas and lines, without blanks or repeats', () => {
    expect(parseList('Payments, fintech\n mobile ,, PAYMENTS')).toEqual([
      'Payments',
      'fintech',
      'mobile',
    ])
  })

  it('checks the settings form before it is sent', () => {
    const ok = checkSettings(settings, 'payments, fintech', 'GreenHouse:Stripe')
    expect(ok).toEqual({
      ok: true,
      settings: {
        ...settings,
        extraTerms: ['payments', 'fintech'],
        boards: ['greenhouse:stripe'],
      },
    })
    const bad = checkSettings(settings, '', 'workday:acme')
    expect(bad.ok).toBe(false)
    expect(checkSettings(settings, 'a,b,c,d,e,f,g,h,i', '').ok).toBe(false)
    expect(checkSettings(settings, 'x'.repeat(41), '').ok).toBe(false)
  })

  it('accepts every preset Kenya board', () => {
    const all = KENYA_BOARDS.map((b) => b.board).join('\n')
    const ok = checkSettings(settings, '', all)
    expect(ok.ok).toBe(true)
    expect(checkSettings(settings, '', 'ashby:ramp').ok).toBe(true)
  })

  it('shows calm copy for errors', () => {
    expect(discoveryCopy('already_running').title).toMatch(/already running/)
    expect(discoveryCopy('weird_code').title).toBe('Something went wrong')
  })
})

describe('google jobs note', () => {
  it('says how to turn it on, or how much is left', async () => {
    const { googleJobsNote } = await import('#/lib/discovery-view')
    expect(googleJobsNote({ available: false, used: 0, limit: 140 })).toMatch(
      /SERPAPI_API_KEY/,
    )
    expect(googleJobsNote({ available: true, used: 0, limit: 140 })).toContain(
      'finds company boards',
    )
    expect(googleJobsNote({ available: true, used: 30, limit: 140 })).toContain(
      '30 of 140 searches used this month, 110 left',
    )
  })
})

describe('close titles', () => {
  it('switches one off and back on, whatever its case', () => {
    const off = setCloseTitle([], 'Backend Engineer', false)
    expect(off).toEqual(['Backend Engineer'])
    expect(looksFor(off, 'backend engineer')).toBe(false)
    expect(setCloseTitle(off, 'BACKEND ENGINEER', true)).toEqual([])
    expect(looksFor([], 'Backend Engineer')).toBe(true)
  })
})
