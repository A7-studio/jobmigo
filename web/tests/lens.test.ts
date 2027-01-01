import { describe, expect, it } from 'vitest'
import type { EvaluatedRequirement, KitContent } from '#/lib/jobs-api'
import { jobsOn, lensItems, numbersIn } from '#/lib/lens'

const block = (text: string, ids: string[]) => ({
  text,
  sources: ids.map((id) => ({ id, label: id, kind: 'achievement' })),
  flags: [],
  numbers: [],
})

const content = {
  docType: 'cv',
  summary: block('I build payments.', ['a']),
  entries: [
    {
      heading: 'Engineer at Acme',
      kind: 'experience',
      source: { id: 'e', label: 'E1', kind: 'experience' },
      bullets: [block('Wrote the tests.', ['b'])],
    },
    {
      heading: 'BSc',
      kind: 'education',
      source: { id: 'd', label: 'D1', kind: 'education' },
      bullets: [],
    },
  ],
  skills: [],
} as unknown as KitContent

const need = (name: string, ids: string[]): EvaluatedRequirement =>
  ({
    need: name,
    importance: 'important',
    quote: '',
    status: ids.length ? 'met' : 'gap',
    evidence: ids.map((id) => ({ id, kind: 'skill', text: id })),
  }) as unknown as EvaluatedRequirement

describe('the lens', () => {
  it('says what this CV shows, what only the profile has, and what is missing', () => {
    const items = lensItems(
      [need('Tests', ['b']), need('Docker', ['z']), need('Kafka', [])],
      content,
    )
    expect(items.map((i) => i.status)).toEqual([
      'shown',
      'elsewhere',
      'missing',
    ])
    expect(items[0].paths).toEqual(['entries.1.bullets.1'])
  })

  it('counts a line the person wrote for a need', () => {
    const [item] = lensItems([need('Kafka', [])], content, {
      Kafka: 'Wrote the tests.',
    })
    expect(item.status).toBe('shown')
  })

  it('offers only jobs for a new line, and finds numbers to confirm', () => {
    expect(jobsOn(content)).toEqual([
      { path: 'entries.1', label: 'Engineer at Acme' },
    ])
    expect(numbersIn('Sent 300 events, 40% faster.')).toEqual(['300', '40%'])
    expect(numbersIn('No figures here.')).toEqual([])
  })
})
