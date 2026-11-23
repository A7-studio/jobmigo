import { call, json } from './profile-api'
import type { Deps } from './profile-api'

export type WhatsappStatus = 'none' | 'pending' | 'verified' | 'stopped'

export type WhatsappState = {
  status: WhatsappStatus
  phoneHint: string | null
  /** Whether the person's plan includes alerts. */
  included: boolean
  alerts: { plan: string; used: number; limit: number; left: number }
  /** Whether WhatsApp is switched on for the whole service. */
  available: boolean
}

export const getWhatsapp = (deps: Deps = {}) =>
  call<WhatsappState>('/api/whatsapp', { method: 'GET' }, deps)

export const sendWhatsappCode = (phone: string, deps: Deps = {}) =>
  call<WhatsappState>('/api/whatsapp/number', json('POST', { phone }), deps)

export const verifyWhatsapp = (code: string, deps: Deps = {}) =>
  call<WhatsappState>('/api/whatsapp/verify', json('POST', { code }), deps)

export const stopWhatsapp = (deps: Deps = {}) =>
  call<WhatsappState>('/api/whatsapp/stop', { method: 'POST' }, deps)

export const resumeWhatsapp = (deps: Deps = {}) =>
  call<WhatsappState>('/api/whatsapp/resume', { method: 'POST' }, deps)

export const removeWhatsapp = (deps: Deps = {}) =>
  call<WhatsappState>('/api/whatsapp', { method: 'DELETE' }, deps)

const PROBLEMS: Record<string, string> = {
  plan_required: 'WhatsApp alerts are part of the paid passes.',
  whatsapp_not_configured: 'WhatsApp alerts are not switched on yet.',
  whatsapp_unavailable: 'WhatsApp is not answering. Try again shortly.',
  whatsapp_rejected: 'We could not message that number on WhatsApp.',
  invalid_request:
    'Use the international form with the country code, like +254712345678.',
  phone_in_use: 'That number is already used by another account.',
  too_soon: 'Wait a minute before asking for another code.',
  too_many_codes: 'Too many codes today. Try again tomorrow.',
  no_code: 'Ask for a new code first.',
  wrong_code: 'That code is not right.',
  code_expired: 'That code has expired. Ask for a new one.',
  too_many_tries: 'Too many wrong tries. Ask for a new code.',
  not_stopped: 'There is nothing to turn back on.',
}

/** What to tell the person when a call fails: plain words, never the raw code. */
export const whatsappProblem = (code: string): string =>
  PROBLEMS[code] ?? 'Something went wrong. Try again.'

/** "6 of 10 alerts left this period". */
export const alertsLeft = (state: WhatsappState): string =>
  `${state.alerts.left} of ${state.alerts.limit} alerts left this period`
