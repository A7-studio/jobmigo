import { describe, expect, it, vi } from 'vitest'
import {
  receiptEmail,
  resetEmail,
  sendQuietly,
  verifyEmail,
} from '#/server/emails'

describe('emails', () => {
  it('escapes a name before it reaches the page', () => {
    const m = verifyEmail({
      to: 'a@b.co',
      name: '<script>alert(1)</script>',
      url: 'https://x.test/v?t=1&u=2',
    })
    expect(m.html).not.toContain('<script>')
    expect(m.html).toContain('&amp;u=2')
    expect(m.text).toContain('https://x.test/v?t=1&u=2')
  })

  it('carries the link in both the text and the button', () => {
    const m = resetEmail({ to: 'a@b.co', url: 'https://x.test/r?token=abc' })
    expect(m.text).toContain('token=abc')
    expect(m.html).toContain('token=abc')
  })

  it('shows the price, taxes included, and the reference', () => {
    const m = receiptEmail({
      to: 'a@b.co',
      label: '30 days',
      endsOn: '28 December 2026',
      addedTo: null,
      price: 'KES 699',
      reference: 'jm_abc',
      appUrl: 'https://jobmigo.test',
    })
    expect(m.text).toContain('KES 699')
    expect(m.text).toContain('on until 28 December 2026')
    expect(m.html).toContain('jm_abc')
  })

  it('says so when the payment became days of a bigger pass', () => {
    const m = receiptEmail({
      to: 'a@b.co',
      label: 'Starter',
      endsOn: '4 January 2027',
      addedTo: 'Pro pass',
      price: 'KES 149',
      reference: 'jm_abc',
      appUrl: 'https://jobmigo.test',
    })
    expect(m.subject).toBe('Your Jobmigo payment added days to your pass')
    for (const body of [m.text, m.html]) {
      expect(body).toContain('You already had a Pro pass')
      expect(body).toContain('4 January 2027')
      expect(body).not.toContain('Starter pass is on')
    }
  })

  it('never throws when sending fails', async () => {
    const provider = { send: vi.fn().mockRejectedValue(new Error('down')) }
    const m = resetEmail({ to: 'a@b.co', url: 'https://x.test' })
    await expect(sendQuietly(m, provider)).resolves.toBe(false)
  })
})
