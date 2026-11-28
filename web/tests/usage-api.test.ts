import { describe, expect, it } from 'vitest'
import type { UsageItem } from '#/lib/usage-api'
import { fillPercent, getUsage, planName, usedOf } from '#/lib/usage-api'

const item = (over: Partial<UsageItem> = {}): UsageItem => ({
  workflow: 'evaluate',
  label: 'fit checks and company briefs',
  used: 30,
  limit: 120,
  usedWhole: 15,
  limitWhole: 60,
  ...over,
})

describe('usage', () => {
  it('shows what was used in whole things, and how full the bar is', () => {
    expect(usedOf(item())).toBe('15 of 60')
    expect(fillPercent(item())).toBe(25)
    expect(fillPercent(item({ used: 500 }))).toBe(100)
    expect(fillPercent(item({ limit: 0 }))).toBe(100)
  })

  it('names the plan', () => {
    expect(planName('free')).toBe('Free plan')
    expect(planName('starter')).toBe('Starter pass')
    expect(planName('plus')).toBe('Plus pass')
    expect(planName('ke_pro')).toBe('Pro pass')
    expect(planName('week')).toBe('7-day pass')
    expect(planName('pro')).toBe('Global pass')
  })

  it('turns a failure into a result and never throws', async () => {
    const down = async () => new Response('{}', { status: 500 })
    expect(
      await getUsage({ fetchFn: down as unknown as typeof fetch }),
    ).toMatchObject({
      ok: false,
    })
    const gone = async () => {
      throw new Error('offline')
    }
    expect(
      await getUsage({ fetchFn: gone as unknown as typeof fetch }),
    ).toMatchObject({
      ok: false,
      code: 'network',
    })
  })
})
