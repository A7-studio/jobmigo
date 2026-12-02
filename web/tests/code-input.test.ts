import { describe, expect, it } from 'vitest'
import { codeFromText, digitsOnly } from '#/lib/code-input'

describe('digitsOnly', () => {
  it('drops everything but digits and stops at six', () => {
    expect(digitsOnly('12a 3-4')).toBe('1234')
    expect(digitsOnly('1234567890')).toBe('123456')
    expect(digitsOnly('')).toBe('')
  })
})

describe('codeFromText', () => {
  it('finds a plain, spaced or dashed code', () => {
    expect(codeFromText('606470')).toBe('606470')
    expect(codeFromText('606 470')).toBe('606470')
    expect(codeFromText(' 606-470\n')).toBe('606470')
  })

  it('finds the code inside a sentence', () => {
    expect(codeFromText('Your code is 606470. Never share it.')).toBe('606470')
  })

  it('ignores text without exactly six digits in a row', () => {
    expect(codeFromText('hello')).toBe('')
    expect(codeFromText('12345')).toBe('')
    expect(codeFromText('1234567')).toBe('')
    expect(codeFromText('call +254 700 000 000')).toBe('')
  })
})
