import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  attachFile,
  fillForm,
  findForm,
  isLeverHost,
  scan,
} from '../src/adapters/lever'
import { attachResume } from '../src/resume'
import { LEVER, siteFor } from '../src/site'
import type { Send } from '../src/messages'
import type { FillData } from '../src/types'

const html = readFileSync(join(__dirname, 'fixtures/lever-apply.html'), 'utf8')

const DATA: FillData = {
  account: { name: 'Samuel Gichu', email: 'sam@example.com' },
  details: {
    phone: '+254 700 000 000',
    city: 'Nairobi',
    country: 'Kenya',
    linkedinUrl: 'https://linkedin.com/in/samuel',
    githubUrl: 'https://github.com/samuel',
    websiteUrl: 'https://a7studio.dev',
  },
}

const value = (name: string) =>
  (document.querySelector(`[name="${name}"]`) as HTMLInputElement).value

beforeEach(() => {
  document.documentElement.innerHTML = html
})

describe('Lever hosts and sites', () => {
  it('knows Lever hosts and nothing else', () => {
    expect(isLeverHost('jobs.lever.co')).toBe(true)
    expect(isLeverHost('jobs.eu.lever.co')).toBe(true)
    expect(isLeverHost('lever.co.evil.test')).toBe(false)
    expect(siteFor('jobs.lever.co')).toBe(LEVER)
    expect(siteFor('example.com')).toBeNull()
  })

  it('maps an apply page back to the posting a saved job has', () => {
    expect(LEVER.jobUrl('https://jobs.lever.co/acme/abc-123/apply')).toBe(
      'https://jobs.lever.co/acme/abc-123',
    )
    expect(
      LEVER.jobUrl('https://jobs.lever.co/acme/abc-123/apply?lever-source=x'),
    ).toBe('https://jobs.lever.co/acme/abc-123?lever-source=x')
  })
})

describe('filling a real Lever form', () => {
  it('finds the form and labels the boxes without the required mark', () => {
    expect(findForm(document)).not.toBeNull()
    const labels = scan(document).map((c) => c.label)
    expect(labels).toContain('Full name')
    expect(labels).toContain('Email')
    expect(labels.some((l) => /✱/.test(l))).toBe(false)
  })

  it('fills name, email, phone, location and links, and reports the rest', async () => {
    const report = await fillForm(document, DATA)
    expect(value('name')).toBe('Samuel Gichu')
    expect(value('email')).toBe('sam@example.com')
    expect(value('phone')).toBe('+254 700 000 000')
    expect(value('location')).toBe('Nairobi, Kenya')
    expect(value('urls[LinkedIn]')).toBe('https://linkedin.com/in/samuel')
    expect(value('urls[GitHub]')).toBe('https://github.com/samuel')
    expect(value('urls[Portfolio]')).toBe('https://a7studio.dev')
    // Current company is not something Jobmigo knows, so it stays for the person.
    expect(value('org')).toBe('')
    expect(report.skipped.some((s) => /company/i.test(s.label))).toBe(true)
  })

  it('never touches checkboxes, radios, the captcha or tracking fields', async () => {
    await fillForm(document, DATA)
    const boxes = document.querySelectorAll<HTMLInputElement>(
      'input[type=checkbox], input[type=radio]',
    )
    expect(Array.from(boxes).some((b) => b.checked)).toBe(false)
    expect(value('h-captcha-response')).toBe('')
    expect(value('accountId')).not.toBe('')
  })

  it('never overwrites what the person already typed', async () => {
    ;(document.querySelector('[name="phone"]') as HTMLInputElement).value =
      '0711'
    await fillForm(document, DATA)
    expect(value('phone')).toBe('0711')
  })
})

describe('the Lever resume', () => {
  const file = new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' })

  it('puts the file in the resume box', () => {
    expect(attachFile(document, 'resume', file)).toBe(true)
    const input = document.querySelector(
      'input[name="resume"]',
    ) as HTMLInputElement
    expect(input.files?.[0]?.name).toBe('cv.pdf')
  })

  it('asks for the posting address, not the apply page', async () => {
    const send = vi.fn(async () => ({
      ok: true,
      data: {
        matched: true,
        hasCv: true,
        company: 'Acme',
        file: {
          filename: 'cv.pdf',
          contentType: 'application/pdf',
          data: 'JVBERg==',
        },
      },
    })) as unknown as Send
    const out = await attachResume(
      document,
      LEVER.jobUrl('https://jobs.lever.co/acme/abc/apply'),
      send,
      LEVER,
    )
    expect(out.status).toBe('attached')
    expect(send).toHaveBeenCalledWith({
      type: 'resume',
      url: 'https://jobs.lever.co/acme/abc',
    })
  })
})
