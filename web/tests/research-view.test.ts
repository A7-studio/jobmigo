import { describe, expect, it } from 'vitest'
import type { Contact, Message } from '#/lib/research-api'
import {
  channelLabel,
  confidenceNote,
  copyText,
  kindLabel,
  messageNeeds,
  orderContacts,
  researchCopy,
} from '#/lib/research-view'

const person = (over: Partial<Contact>): Contact => ({
  id: 'c',
  name: 'Amina',
  role: null,
  email: null,
  emailConfidence: null,
  link: null,
  source: 'manual',
  sourceUrl: null,
  confirmed: false,
  note: '',
  ...over,
})

const message = (over: Partial<Message>): Message => ({
  id: 'm',
  contactId: 'c',
  kind: 'intro',
  channel: 'email',
  subject: 'Your Flutter role',
  body: 'Hello.',
  sources: [],
  flags: [],
  numbers: [],
  edited: false,
  status: 'draft',
  sentAt: null,
  repliedAt: null,
  createdAt: '',
  ...over,
})

describe('research view', () => {
  it('words how sure the finder is without promising', () => {
    expect(confidenceNote({ emailConfidence: null })).toBeNull()
    expect(confidenceNote({ emailConfidence: 95 })).toBe('Very likely correct')
    expect(confidenceNote({ emailConfidence: 75 })).toBe('Probably correct')
    expect(confidenceNote({ emailConfidence: 55 })).toBe('Worth checking')
  })

  it('says what is wrong with a draft in plain words', () => {
    expect(
      messageNeeds(message({ flags: ['unsupported_number'], numbers: ['40'] })),
    ).toEqual(['The number 40 is not in your confirmed facts.'])
    expect(
      messageNeeds(
        message({
          flags: ['unsupported_number', 'no_source'],
          numbers: ['3', '9'],
        }),
      ),
    ).toEqual([
      'The numbers 3, 9 are not in your confirmed facts.',
      'It is not tied to a fact you confirmed.',
    ])
    expect(messageNeeds(message({}))).toEqual([])
  })

  it('copies the subject with an email and only the text otherwise', () => {
    expect(copyText(message({}))).toBe('Subject: Your Flutter role\n\nHello.')
    expect(copyText(message({ channel: 'linkedin', subject: null }))).toBe(
      'Hello.',
    )
    expect(copyText(message({ subject: null }))).toBe('Hello.')
  })

  it('puts confirmed people first, keeping the order within each group', () => {
    const ordered = orderContacts([
      person({ id: 'a' }),
      person({ id: 'b', confirmed: true }),
      person({ id: 'c' }),
      person({ id: 'd', confirmed: true }),
    ])
    expect(ordered.map((p) => p.id)).toEqual(['b', 'd', 'a', 'c'])
  })

  it('has words for kinds and channels, and never shows a code', () => {
    expect(kindLabel('follow_up')).toBe('Follow up')
    expect(channelLabel('linkedin')).toBe('LinkedIn message')
    for (const code of [
      'contact_not_confirmed',
      'no_confirmed_profile',
      'already_sent',
      'lookup_failed',
      'unheard_of_code',
    ]) {
      const copy = researchCopy(code)
      expect(copy.title + copy.body).not.toMatch(/_|undefined/)
    }
    expect(researchCopy('unheard_of_code').title).toBe('Something went wrong')
  })
})
