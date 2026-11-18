import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  attachFile,
  fillForm,
  findForm,
  isAshbyHost,
  questions,
  scan,
} from '../src/adapters/ashby'
import { attachResume } from '../src/resume'
import { ASHBY, siteFor } from '../src/site'
import type { Send } from '../src/messages'
import type { FillData } from '../src/types'

const html = readFileSync(
  join(__dirname, 'fixtures/ashby-application.html'),
  'utf8',
)

const DATA: FillData = {
  account: { name: 'Samuel Gichu', email: 'sam@example.com' },
  details: {
    linkedinUrl: 'https://linkedin.com/in/samuel',
    needsSponsorship: 'no',
    authorizedToWork: 'Kenya',
  },
}

const value = (id: string) =>
  (document.getElementById(id) as HTMLInputElement).value
const pressed = (path: string) =>
  Array.from(
    document.querySelectorAll<HTMLButtonElement>(
      `[data-field-path="${path}"] button[data-option]`,
    ),
  )
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.dataset.option)

beforeEach(() => {
  document.documentElement.innerHTML = html
  // Ashby's yes/no buttons are controlled by React; stand in by marking the pressed one.
  document.addEventListener(
    'click',
    (event) => {
      const button = (event.target as HTMLElement).closest(
        'button[data-option]',
      )
      if (button) button.setAttribute('aria-pressed', 'true')
    },
    { once: false },
  )
})

describe('Ashby sites', () => {
  it('knows the Ashby host and maps the application page to the posting', () => {
    expect(isAshbyHost('jobs.ashbyhq.com')).toBe(true)
    expect(isAshbyHost('ashbyhq.com.evil.test')).toBe(false)
    expect(siteFor('jobs.ashbyhq.com')).toBe(ASHBY)
    expect(
      ASHBY.jobUrl('https://jobs.ashbyhq.com/andela/abc/application'),
    ).toBe('https://jobs.ashbyhq.com/andela/abc')
  })
})

describe('filling a real Ashby form', () => {
  it('finds the form block, which is not a <form>', () => {
    expect(document.querySelector('form')).toBeNull()
    expect(findForm(document)).not.toBeNull()
    expect(scan(document).map((c) => c.label)).toContain('Name')
  })

  it('fills name, email and the link, and presses only plain yes or no', async () => {
    const report = await fillForm(document, DATA)
    expect(value('_systemfield_name')).toBe('Samuel Gichu')
    expect(value('_systemfield_email')).toBe('sam@example.com')
    expect(value('748f2f13-8ede-4e82-ac40-1b72a4d8dd92')).toBe(
      'https://linkedin.com/in/samuel',
    )
    // Sponsorship is a plain "no". Work authorisation is free text, so it stays for the person.
    expect(pressed('19187ff4-0000-0000-0000-000000000001')).toEqual(['no'])
    expect(pressed('19187ff4-322f-4a6d-83a2-e62dc0fd1726')).toEqual([])
    expect(report.skipped.some((s) => /work authori/i.test(s.label))).toBe(true)
  })

  it('never presses the submit button or the sensitive radios', async () => {
    const submit = vi.fn()
    document
      .querySelector('button[type=submit]')
      ?.addEventListener('click', submit)
    await fillForm(document, DATA)
    expect(submit).not.toHaveBeenCalled()
    expect(
      Array.from(
        document.querySelectorAll<HTMLInputElement>('input[type=radio]'),
      ).some((r) => r.checked),
    ).toBe(false)
  })

  it('does not change a yes/no the person already chose', async () => {
    document
      .querySelector(
        '[data-field-path="19187ff4-0000-0000-0000-000000000001"] [data-option="yes"]',
      )
      ?.setAttribute('aria-pressed', 'true')
    await fillForm(document, DATA)
    expect(pressed('19187ff4-0000-0000-0000-000000000001')).toEqual(['yes'])
  })
})

describe('the Ashby resume', () => {
  it('attaches to the resume box and asks for the posting address', async () => {
    const send = vi.fn(async () => ({
      ok: true,
      data: {
        matched: true,
        hasCv: true,
        company: 'Andela',
        file: {
          filename: 'cv.pdf',
          contentType: 'application/pdf',
          data: 'JVBERg==',
        },
      },
    })) as unknown as Send
    const out = await attachResume(
      document,
      ASHBY.jobUrl('https://jobs.ashbyhq.com/andela/abc/application'),
      send,
      ASHBY,
    )
    expect(out.status).toBe('attached')
    expect(send).toHaveBeenCalledWith({
      type: 'resume',
      url: 'https://jobs.ashbyhq.com/andela/abc',
    })
    const input = document.getElementById(
      '_systemfield_resume',
    ) as HTMLInputElement
    expect(input.files?.[0]?.name).toBe('cv.pdf')
    expect(attachFile(document, new File(['x'], 'b.pdf'))).toBe(true)
  })
})

describe('Ashby open questions', () => {
  it('lists an empty long text question and puts the chosen answer in', () => {
    const entry = document.createElement('div')
    entry.className = 'ashby-application-form-field-entry'
    entry.innerHTML =
      '<label for="q1" class="ashby-application-form-question-title">Why do you want to work at Andela?</label><textarea id="q1"></textarea>'
    document
      .querySelector('.ashby-application-form-section-container')
      ?.append(entry)
    const found = questions(document)
    expect(found.map((q) => q.label)).toEqual([
      'Why do you want to work at Andela?',
    ])
    found[0]?.use('Because of the mission.')
    expect((document.getElementById('q1') as HTMLTextAreaElement).value).toBe(
      'Because of the mission.',
    )
    // Once it has text, it is no longer an open question.
    expect(questions(document)).toEqual([])
  })

  it('does not offer name, email or sensitive boxes as questions', () => {
    expect(questions(document)).toEqual([])
  })
})
