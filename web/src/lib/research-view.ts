/** Pure rules for the People and Messages section: words, checks and the copy to clip. */

import type { Channel, Contact, Message, MessageKind } from './research-api'
import { PLAN_TITLE, QUOTA_TITLE } from './quota'

export const KIND_OPTIONS: { value: MessageKind; label: string }[] = [
  { value: 'intro', label: 'Introduce myself' },
  { value: 'referral', label: 'Ask for a referral' },
  { value: 'follow_up', label: 'Follow up' },
  { value: 'check_back', label: 'Ask when to check back' },
  { value: 'feedback', label: 'Ask for feedback' },
]

export const CHANNEL_OPTIONS: { value: Channel; label: string }[] = [
  { value: 'email', label: 'Email' },
  { value: 'linkedin', label: 'LinkedIn message' },
  { value: 'other', label: 'Something else' },
]

export const kindLabel = (kind: MessageKind): string =>
  KIND_OPTIONS.find((k) => k.value === kind)?.label ?? 'Message'

export const channelLabel = (channel: Channel): string =>
  CHANNEL_OPTIONS.find((c) => c.value === channel)?.label ?? 'Message'

/** How sure the finder is of an address, in words. Nothing here is a promise. */
export function confidenceNote(
  contact: Pick<Contact, 'emailConfidence'>,
): string | null {
  const c = contact.emailConfidence
  if (c === null) return null
  if (c >= 90) return 'Very likely correct'
  if (c >= 70) return 'Probably correct'
  return 'Worth checking'
}

/** What is wrong with a draft, in plain words, for the lines under it. */
export function messageNeeds(
  message: Pick<Message, 'flags' | 'numbers'>,
): string[] {
  const out: string[] = []
  for (const flag of message.flags) {
    if (flag === 'unsupported_number') {
      out.push(
        message.numbers.length > 0
          ? `The ${message.numbers.length === 1 ? 'number' : 'numbers'} ${message.numbers.join(', ')} ${message.numbers.length === 1 ? 'is' : 'are'} not in your confirmed facts.`
          : 'A number in it is not in your confirmed facts.',
      )
    } else if (flag === 'no_source') {
      out.push('It is not tied to a fact you confirmed.')
    } else if (flag === 'too_long') {
      out.push('It is long for a first message.')
    } else if (flag === 'empty') {
      out.push('It is empty.')
    }
  }
  return out
}

/** The text to copy: the subject on its own line for an email, then the message. */
export function copyText(
  message: Pick<Message, 'subject' | 'body' | 'channel'>,
): string {
  return message.channel === 'email' && message.subject
    ? `Subject: ${message.subject}\n\n${message.body}`
    : message.body
}

/** People you have confirmed come first, then the rest, each in the order found. */
export function orderContacts(contacts: readonly Contact[]): Contact[] {
  return [...contacts].sort((a, b) => Number(b.confirmed) - Number(a.confirmed))
}

type Copy = { title: string; body: string }

/** Calm wording for a research error code; never shows a code or a raw message. */
export function researchCopy(code: string): Copy {
  switch (code) {
    case 'no_confirmed_profile':
      return {
        title: 'Confirm your profile first',
        body: 'Messages only use facts you have confirmed. Review your profile, then try again.',
      }
    case 'contact_not_confirmed':
      return {
        title: 'Confirm this person first',
        body: 'We only write to people you have confirmed.',
      }
    case 'already_exists':
      return {
        title: 'That person is already listed',
        body: 'Someone with that name is already here.',
      }
    case 'limit_reached':
      return {
        title: 'That is the limit for now',
        body: 'Remove someone or a message you no longer need, or wait for next month.',
      }
    case 'hunter_not_configured':
      return {
        title: 'Finding people is not switched on',
        body: 'You can still add people you find yourself.',
      }
    case 'lookup_failed':
      return {
        title: 'We could not look up people just now',
        body: 'Try again in a minute, or add someone yourself.',
      }
    case 'already_sent':
      return {
        title: 'That message was sent',
        body: 'Mark it as not sent to change it.',
      }
    case 'validation_failed':
      return {
        title: 'That was not accepted',
        body: 'Check the name, email and link, then try again.',
      }
    case 'ai_not_configured':
      return {
        title: 'Writing is not switched on',
        body: 'No model is set up on this machine yet.',
      }
    case 'plan_required':
      return {
        title: PLAN_TITLE,
        body: 'Writing messages is not part of the free plan. See Plan and billing.',
      }
    case 'quota_reached':
      return {
        title: QUOTA_TITLE,
        body: 'This allowance is used up. Plan and billing shows when it renews.',
      }
    case 'ai_unavailable':
    case 'ai_output_invalid':
      return {
        title: 'That did not finish',
        body: 'The model did not give a usable answer. Nothing was saved. Try again.',
      }
    case 'network':
      return {
        title: 'We could not reach Jobmigo',
        body: 'Check your connection and try again. Nothing changed.',
      }
    default:
      return {
        title: 'Something went wrong',
        body: 'Try again in a moment. Nothing was saved.',
      }
  }
}
