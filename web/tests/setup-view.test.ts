import { describe, expect, it } from 'vitest'
import type { Profile } from '#/lib/profile-view'
import {
  EMPTY_SETUP,
  shortRoles,
  checkSetup,
  needsSetup,
  roleSuggestions,
} from '#/lib/setup-view'

const exp = (role: string, isCurrent = false) => ({
  id: role,
  status: 'confirmed',
  company: 'Acme',
  role,
  start: null,
  end: null,
  isCurrent,
  bullets: [],
})

describe('setup view', () => {
  it('suggests your own roles, current one first, without repeats', () => {
    const profile = {
      experiences: [
        exp('Flutter Engineer'),
        exp('Full Stack Engineer', true),
        exp('flutter engineer'),
        exp(''),
      ],
    } as unknown as Profile
    expect(roleSuggestions(profile)).toEqual([
      'Full Stack Engineer',
      'Flutter Engineer',
    ])
    expect(roleSuggestions(null)).toEqual([])
  })

  it('cuts a long job title down to the role names in it', () => {
    expect(shortRoles('Full Stack Engineer - Fintech & Payments')).toEqual([
      'Full Stack Engineer',
    ])
    expect(shortRoles('Mobile Team Lead - Senior Flutter Engineer')).toEqual([
      'Mobile Team Lead',
      'Senior Flutter Engineer',
    ])
    expect(
      shortRoles('Software Engineer - Mobile & Web (Flutter / React)'),
    ).toEqual(['Software Engineer'])
    expect(shortRoles('Co-founder')).toEqual(['Co-founder'])
    expect(shortRoles('')).toEqual([])
  })

  it('turns the answers into preferences', () => {
    const result = checkSetup({
      ...EMPTY_SETUP,
      roles: ['  Flutter  Engineer ', 'flutter engineer', 'Node.js Developer'],
      modes: ['remote', 'hybrid'],
      place: 'Nairobi, Kenya',
      pay: '1,000',
      per: 'month',
      currency: 'USD',
    })
    expect(result).toEqual({
      ok: true,
      preferences: {
        targetRoles: ['Flutter Engineer', 'Node.js Developer'],
        workModes: ['remote', 'hybrid'],
        locations: ['Nairobi, Kenya'],
        eligibility: 'Based in Nairobi, Kenya.',
        salaryFloor: 1000,
        currency: 'USD',
      },
    })
  })

  it('keeps the floor per month, whichever way it was typed', () => {
    const floor = (pay: string, per: 'month' | 'year') => {
      const r = checkSetup({ ...EMPTY_SETUP, roles: ['Designer'], pay, per })
      return r.ok ? r.preferences.salaryFloor : null
    }
    expect(floor('150,000', 'month')).toBe(150000)
    expect(floor('120000', 'year')).toBe(10000)
    expect(floor('100000', 'year')).toBe(8333)
    expect(floor('5', 'year')).toBe(1)
  })

  it('leaves pay and place out when they are not given', () => {
    const result = checkSetup({ ...EMPTY_SETUP, roles: ['Designer'] })
    expect(result.ok && result.preferences).toMatchObject({
      locations: [],
      eligibility: null,
      salaryFloor: null,
      currency: null,
    })
  })

  it('says what is wrong in one plain sentence', () => {
    const bad = (over: Partial<typeof EMPTY_SETUP>) => {
      const r = checkSetup({ ...EMPTY_SETUP, roles: ['Designer'], ...over })
      return r.ok ? null : r.error
    }
    expect(checkSetup(EMPTY_SETUP)).toEqual({
      ok: false,
      error: 'Add at least one role you are looking for.',
    })
    expect(bad({ modes: [] })).toMatch(/way you would work/)
    expect(bad({ pay: 'lots' })).toMatch(/whole number/)
    expect(bad({ pay: '0' })).toMatch(/whole number/)
    expect(bad({ pay: '1234567890' })).toMatch(/whole number/)
    expect(bad({ pay: '850000', per: 'month' })).toBeNull()
    expect(bad({ roles: ['x'.repeat(81)] })).toMatch(/under 80/)
    expect(
      bad({ roles: Array.from({ length: 11 }, (_, i) => `Role ${i}`) }),
    ).toMatch(/10 roles/)
  })

  it('shows setup only to someone with no roles anywhere', () => {
    const t = (roles: string[]) => ({ preferences: { targetRoles: roles } })
    expect(needsSetup([])).toBe(true)
    expect(needsSetup([t([]), t([])])).toBe(true)
    expect(needsSetup([t([]), t(['Designer'])])).toBe(false)
  })
})
