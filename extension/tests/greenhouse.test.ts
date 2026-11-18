import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { splitName, answerFor, normalise } from '../src/answers'
import {
  attachFile,
  bestOption,
  fillForm,
  findForm,
  isGreenhouseHost,
  scan,
} from '../src/adapters/greenhouse'
import type { FillData } from '../src/types'

const html = readFileSync(
  join(__dirname, 'fixtures/greenhouse-job-boards.html'),
  'utf8',
)

const DATA: FillData = {
  account: { name: 'Samuel Gichu', email: 'sam@example.com' },
  details: {
    phone: '+254 700 000 000',
    city: 'Nairobi',
    country: 'Kenya',
    linkedinUrl: 'https://linkedin.com/in/samuel',
    websiteUrl: null,
    needsSponsorship: 'no',
    authorizedToWork: 'Kenya, and remote for any employer',
  },
}

/** A stand-in for the page's dropdown library: typing lists options, clicking one picks it. */
let stopDropdowns = () => {}
function fakeDropdowns(choices: (id: string) => string[]) {
  const onInput = (event: Event) => {
    const input = event.target as HTMLInputElement
    if (input.getAttribute?.('role') !== 'combobox') return
    document.querySelectorAll('[data-fake-option]').forEach((n) => n.remove())
    if (!input.value) return
    for (const text of choices(input.id)) {
      if (!text.toLowerCase().includes(input.value.toLowerCase())) continue
      const option = document.createElement('div')
      option.setAttribute('role', 'option')
      option.setAttribute('data-fake-option', '')
      option.textContent = text
      option.addEventListener('click', () => {
        document
          .querySelectorAll('[data-fake-option]')
          .forEach((n) => n.remove())
        const shown = document.createElement('div')
        shown.className = 'select__single-value'
        shown.textContent = text
        input.parentElement?.parentElement?.appendChild(shown)
      })
      document.body.appendChild(option)
    }
  }
  document.addEventListener('input', onInput)
  stopDropdowns = () => document.removeEventListener('input', onInput)
}

afterEach(() => stopDropdowns())

beforeEach(() => {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  document.body.innerHTML = parsed.body.innerHTML
})

describe('finding the form', () => {
  it('recognises the application form and the hosts', () => {
    expect(findForm(document)).not.toBeNull()
    expect(isGreenhouseHost('job-boards.eu.greenhouse.io')).toBe(true)
    expect(isGreenhouseHost('evil.example.com')).toBe(false)
  })

  it('lists the real controls with the labels a person sees', () => {
    const labels = scan(document)
      .filter((c) => c.kind !== 'file')
      .map((c) => c.label)
    expect(labels).toEqual([
      'First Name',
      'Last Name',
      'Preferred First Name',
      'Email',
      'Country',
      'Phone',
      'NDPA Consent',
      'Have you previously been employed by Moniepoint?',
      'LinkedIn Profile',
      'Website',
      'Do you have at least 2 years of experience leading a team?',
      'Do you currently have the legal right to work, without requiring employer sponsorship, in Poland?',
    ])
  })

  it('does not list the invisible required proxies', () => {
    expect(
      scan(document).some((c) => c.el.getAttribute('aria-hidden') === 'true'),
    ).toBe(false)
  })
})

describe('filling the real form', () => {
  it('fills what the saved details answer and reports everything else', async () => {
    fakeDropdowns((id) =>
      id === 'country' ? ['Kenya', 'Kuwait'] : ['Yes', 'No'],
    )
    const report = await fillForm(document, DATA)

    const value = (id: string) =>
      (document.getElementById(id) as HTMLInputElement).value
    expect(value('first_name')).toBe('Samuel')
    expect(value('last_name')).toBe('Gichu')
    expect(value('email')).toBe('sam@example.com')
    expect(value('phone')).toBe('+254 700 000 000')
    expect(value('question_9413871101')).toBe('https://linkedin.com/in/samuel')
    expect(document.querySelector('.select__single-value')?.textContent).toBe(
      'Kenya',
    )

    const filled = report.filled.map((f) => f.label)
    expect(filled).toEqual([
      'First Name',
      'Last Name',
      'Email',
      'Country',
      'Phone',
      'LinkedIn Profile',
    ])
    const skipped = Object.fromEntries(
      report.skipped.map((s) => [s.label, s.reason]),
    )
    expect(skipped['NDPA Consent']).toBe('consent')
    expect(skipped['Website']).toBe('no_value')
    expect(skipped['Preferred First Name']).toBe('unknown')
    expect(skipped['Have you previously been employed by Moniepoint?']).toBe(
      'unknown',
    )
    expect(
      skipped['Do you have at least 2 years of experience leading a team?'],
    ).toBe('unknown')
    expect(
      skipped[
        'Do you currently have the legal right to work, without requiring employer sponsorship, in Poland?'
      ],
    ).toBe('needs_you')
    // Nothing is left unaccounted for.
    expect(report.filled.length + report.skipped.length).toBe(12)
  })

  it('never overwrites what the person already typed', async () => {
    fakeDropdowns(() => [])
    const first = document.getElementById('first_name') as HTMLInputElement
    first.value = 'Sam'
    const report = await fillForm(document, DATA)
    expect(first.value).toBe('Sam')
    expect(report.skipped).toContainEqual({
      label: 'First Name',
      reason: 'has_value',
    })
  })

  it('leaves a dropdown empty when the page has no matching choice', async () => {
    fakeDropdowns((id) => (id === 'country' ? ['Uganda'] : []))
    const report = await fillForm(document, DATA)
    expect(report.skipped).toContainEqual({
      label: 'Country',
      reason: 'no_match',
    })
    expect((document.getElementById('country') as HTMLInputElement).value).toBe(
      '',
    )
  })

  it('does not fill an empty profile, and says why', async () => {
    fakeDropdowns(() => [])
    const report = await fillForm(document, {
      account: { name: null, email: 'a@b.co' },
      details: {},
    })
    expect(report.filled.map((f) => f.label)).toEqual(['Email'])
    expect(report.skipped).toContainEqual({
      label: 'First Name',
      reason: 'no_value',
    })
  })
})

describe('the resume box', () => {
  it('takes a file as if the person chose it', () => {
    const file = new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' })
    let changed = 0
    document
      .getElementById('resume')
      ?.addEventListener('change', () => changed++)
    expect(attachFile(document, 'resume', file)).toBe(true)
    const files = (document.getElementById('resume') as HTMLInputElement).files
    expect(files?.[0]?.name).toBe('cv.pdf')
    expect(changed).toBe(1)
  })

  it('reports when the form has no such box', () => {
    document.body.innerHTML = ''
    expect(attachFile(document, 'resume', new File([], 'x.pdf'))).toBe(false)
  })
})

describe('answers', () => {
  it('splits names by the last word', () => {
    expect(splitName('Samuel Gichu')).toEqual({
      first: 'Samuel',
      last: 'Gichu',
    })
    expect(splitName('Mary Jane Watson')).toEqual({
      first: 'Mary Jane',
      last: 'Watson',
    })
    expect(splitName('Madonna')).toEqual({ first: 'Madonna', last: null })
    expect(splitName(null)).toEqual({ first: null, last: null })
  })

  it('normalises labels', () => {
    expect(normalise(' LinkedIn   Profile * (optional)')).toBe(
      'linkedin profile',
    )
  })

  it.each([
    ['Gender', 'sensitive'],
    ['Are you a protected veteran?', 'sensitive'],
    ['Disability status', 'sensitive'],
    ['I agree to the privacy policy', 'consent'],
    ['Do you have a driving licence?', 'unknown'],
  ])('leaves "%s" alone as %s', (label, reason) => {
    expect(answerFor(label, DATA, false)).toEqual({ kind: 'skip', reason })
  })

  it('answers sponsorship and relocation only from saved choices', () => {
    expect(
      answerFor('Will you require visa sponsorship?', DATA, true),
    ).toMatchObject({ value: 'No' })
    expect(answerFor('Are you willing to relocate?', DATA, true)).toEqual({
      kind: 'skip',
      reason: 'no_value',
    })
  })

  it('types work rights into a text box but never picks yes or no for it', () => {
    const q = 'Are you legally authorized to work in the United States?'
    expect(answerFor(q, DATA, false)).toMatchObject({
      value: DATA.details.authorizedToWork,
    })
    expect(answerFor(q, DATA, true)).toEqual({
      kind: 'skip',
      reason: 'needs_you',
    })
  })

  it('joins city and country for a location question', () => {
    expect(answerFor('Current location', DATA, false)).toMatchObject({
      value: 'Nairobi, Kenya',
    })
  })

  it('picks the closest option', () => {
    const options = [{ text: 'Kenya (+254)' }, { text: 'Kenyan Hall' }]
    expect(bestOption(options, 'kenya')?.text).toBe('Kenya (+254)')
    expect(bestOption([{ text: 'Uganda' }], 'Kenya')).toBeNull()
  })
})
