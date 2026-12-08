import { describe, expect, it, vi } from 'vitest'
import { copyFor } from '../src/lib/cv-view'
import { fitCopy } from '../src/lib/fit-view'
import { kitCopy } from '../src/lib/kit-view'
import { gateOf, onPlanGate, showPlanGate } from '../src/lib/plan-gate'
import { prepareCopy } from '../src/lib/prepare-view'
import { researchCopy } from '../src/lib/research-view'
import { PLAN_TITLE } from '../src/lib/quota'

class StepError extends Error {
  code: string
  constructor(code: string) {
    super('failed')
    this.code = code
  }
}

describe('plan gate', () => {
  it('reads the refusal from a code, a coded error or an error message', () => {
    expect(gateOf('plan_required')).toBe('plan_required')
    expect(gateOf(new StepError('quota_reached'))).toBe('quota_reached')
    expect(gateOf(new Error('guest_limit'))).toBe('guest_limit')
    expect(gateOf(new Error('network'))).toBeNull()
    expect(gateOf('toString')).toBeNull()
    expect(gateOf(undefined)).toBeNull()
  })

  it('tells listeners about plan limits only', () => {
    const heard = vi.fn()
    const stop = onPlanGate(heard)
    showPlanGate(new Error('unexpected'))
    showPlanGate('plan_required')
    stop()
    showPlanGate('plan_required')
    expect(heard.mock.calls).toEqual([['plan_required']])
  })

  it('never answers a plan refusal with "something went wrong"', () => {
    const titles = [
      copyFor('plan_required').title,
      fitCopy('plan_required').title,
      prepareCopy('plan_required').title,
      researchCopy('plan_required').title,
    ]
    expect(titles).toEqual(Array(4).fill(PLAN_TITLE))
    expect(kitCopy('plan_required').action).toBe('plans')
  })
})
