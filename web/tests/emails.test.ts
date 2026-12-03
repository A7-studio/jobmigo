import { describe, expect, it, vi } from 'vitest'
import { receiptEmail, sendQuietly, signInCodeEmail } from '#/server/emails'

describe('emails', () => {
  it('carries the sign-in code in the subject, text and page', () => {
    const m = signInCodeEmail({ to: 'a@b.co', code: '482913' })
    for (const part of [m.subject, m.text, m.html]) {
      expect(part).toContain('482913')
    }
  })

  it('links to the sign-in page, shows a hidden preview and keeps the code unlinked', () => {
    const m = signInCodeEmail({
      to: 'a@b.co',
      code: '482913',
      appUrl: 'https://jobmigo.test/',
    })
    expect(m.html).toContain('href="https://jobmigo.test/sign-in"')
    expect(m.text).toContain('https://jobmigo.test/sign-in')
    expect(m.html).toContain('display:none')
    expect(m.html).toContain('prefers-color-scheme:dark')
    expect(m.html).toContain('expires in 10 minutes')
    expect(m.html).toContain('user-select:all')
    expect(m.html).toContain('verification code is')
    expect(m.text).not.toContain('//sign-in')
  })

  it('has no button when the app address is not known', () => {
    const m = signInCodeEmail({ to: 'a@b.co', code: '482913' })
    expect(m.html).not.toContain('<a ')
    expect(m.text).not.toContain('http')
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
    const m = signInCodeEmail({ to: 'a@b.co', code: '000000' })
    await expect(sendQuietly(m, provider)).resolves.toBe(false)
  })
})

describe('digest email details', () => {
  it('shows fit, location, pay, age, reason and a link per job', async () => {
    const { digestEmail } = await import('../src/server/lifecycle-emails')
    const mail = digestEmail({
      to: 'a@b.c',
      name: 'Ada Lovelace',
      count: 5,
      now: new Date('2026-11-19T06:00:00Z'),
      top: [
        {
          title: 'Dev <b>',
          company: 'Acme',
          score: 91,
          location: 'Nairobi',
          salary: 'KES 300k',
          postedAt: '2026-11-17T06:00:00Z',
          reason: 'Flutter match',
        },
        { title: 'Bare', company: 'Zed' },
      ],
      appUrl: 'https://x.test',
      unsubscribeUrl: 'https://x.test/u',
    })
    expect(mail.html).toContain('91% fit')
    expect(mail.html).toContain('Nairobi')
    expect(mail.html).toContain('KES 300k')
    expect(mail.html).toContain('Posted 2 days ago')
    expect(mail.html).toContain('Flutter match')
    expect(mail.html).toContain('See all 5 jobs')
    expect(mail.html).toContain('...and 3 more')
    expect(mail.html).toContain('Dev &lt;b&gt;')
    expect(mail.html).not.toContain('Dev <b>')
    expect(mail.text).toContain('Dev <b> at Acme (91% fit, Nairobi')
    expect(mail.text).toContain('- Bare at Zed')
  })
})
