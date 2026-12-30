import { describe, expect, it } from 'vitest'
import { toForm, fromForm } from '#/lib/extension-api'
import { answersNote, initials, opens, passView, toCheck } from '#/lib/me-view'
import type { Profile } from '#/lib/profile-view'
import type { Usage } from '#/lib/usage-api'

const usage = (over: Partial<Usage> = {}): Usage => ({
  plan: 'plus',
  until: '2026-12-31T12:00:00Z',
  month: '2026-12',
  renewsAt: null,
  items: [
    {
      workflow: 'tailor',
      label: 'CVs and letters',
      used: 4,
      limit: 12,
      usedWhole: 2,
      limitWhole: 6,
    },
  ],
  ...over,
})
const now = Date.parse('2026-12-30T10:00:00Z')

describe('the lines on Me', () => {
  it('says what is left on a pass and when it ends', () => {
    expect(passView(usage(), now)).toEqual({
      name: 'Plus pass',
      big: '2 days left',
      ends: 'Ends 31 December',
      left: [{ label: 'CVs and letters', left: 4, of: 6 }],
      paid: true,
    })
    const last = usage({ until: '2026-12-30T12:00:00Z' })
    expect(passView(last, now).big).toBe('1 day left')
    expect(passView(usage({ plan: 'free', until: null }), now)).toMatchObject({
      name: 'Free plan',
      big: null,
      ends: null,
      paid: false,
    })
    expect(passView(usage({ items: [] }), now).left).toEqual([])
  })

  it('makes initials from the first and last name', () => {
    expect(initials('Amina Wanjiru Otieno')).toBe('AO')
    expect(initials(' grace ')).toBe('G')
    expect(initials('')).toBe('')
  })

  it('counts the answers given and the facts to check', () => {
    const none = fromForm(toForm({} as never))
    expect(answersNote(none)).toBe('0 of 12')
    expect(answersNote({ ...none, phone: '+254', city: 'Nakuru' })).toBe(
      '2 of 12',
    )
    const profile = (status: string) =>
      ({
        experiences: [],
        skills: [{ id: 's', status, name: 'Excel' }],
        achievements: [],
        projects: [],
        education: [],
      }) as unknown as Profile
    expect(toCheck(profile('extracted'))).toBe(1)
    expect(toCheck(profile('confirmed'))).toBe(0)
  })

  it('opens only what is there for this person', () => {
    expect(opens('email', false)).toBe('email')
    expect(opens('email', true)).toBeUndefined()
    expect(opens('data', true)).toBe('data')
    expect(opens('nonsense', false)).toBeUndefined()
  })
})
