import { describe, expect, it } from 'vitest'
import {
  codeMessage,
  googleMessage,
  greetingName,
  safeNext,
} from '#/lib/auth-copy'

describe('googleMessage', () => {
  it('says nothing without an error', () => {
    expect(googleMessage(undefined)).toBeUndefined()
  })
  it('explains an account that could not be joined', () => {
    expect(googleMessage('account_not_linked')).toMatch(/emailed code/)
  })
  it('explains a cancelled Google screen', () => {
    expect(googleMessage('access_denied')).toMatch(/cancelled/)
  })
  it('falls back to a plain message', () => {
    expect(googleMessage('state_mismatch')).toMatch(/could not sign you in/)
  })
})

describe('greetingName', () => {
  it('uses the first name', () => {
    expect(greetingName('Wanjiru Kamau')).toBe('Wanjiru')
  })
  it('uses the part before @ for an email', () => {
    expect(greetingName('wanjiru@example.com')).toBe('wanjiru')
  })
  it('greets nobody by a placeholder name', () => {
    expect(greetingName('Anonymous')).toBeNull()
    expect(greetingName('  ')).toBeNull()
    expect(greetingName(null)).toBeNull()
  })
})

describe('safeNext', () => {
  it('keeps a path on this site', () => {
    expect(safeNext('/billing?plan=pro30&currency=KES')).toBe(
      '/billing?plan=pro30&currency=KES',
    )
  })
  it('refuses anything that could leave the site', () => {
    for (const bad of [
      'https://evil.test',
      '//evil.test',
      '/\\evil.test',
      'billing',
      '/x\nLocation: https://evil.test',
      42,
      undefined,
    ]) {
      expect(safeNext(bad)).toBeUndefined()
    }
  })
})

describe('codeMessage', () => {
  it('names each way a code can fail', () => {
    expect(codeMessage('INVALID_OTP')).toMatch(/not right/)
    expect(codeMessage('OTP_EXPIRED')).toMatch(/expired/)
    expect(codeMessage('TOO_MANY_ATTEMPTS')).toMatch(/new code/)
    expect(codeMessage('TOO_MANY_CODES')).toMatch(/an hour/)
    expect(codeMessage('CODE_NOT_SENT')).toMatch(/could not send/)
    expect(codeMessage('CODES_BUSY')).toMatch(/busy/)
    expect(codeMessage('INVALID_EMAIL')).toMatch(/valid email/)
  })
  it('asks for a pause when rate limited', () => {
    expect(codeMessage(undefined, 429)).toMatch(/Wait a minute/)
    expect(codeMessage(undefined)).toMatch(/went wrong/)
  })
})
