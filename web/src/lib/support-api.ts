import type { Result } from './profile-api'

export type ThreadMessage = {
  fromStaff: boolean
  body: string
  createdAt: string
}
export type Ticket = {
  id: string
  subject: string
  status: 'open' | 'answered' | 'closed'
  updatedAt: string
  email?: string
  messages: ThreadMessage[]
}

const SAFE_CODE = /^[a-z][a-z_]{0,49}$/

async function call<T>(url: string, body?: unknown): Promise<Result<T>> {
  try {
    const response = await fetch(url, {
      credentials: 'same-origin',
      ...(body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }),
    })
    const data: unknown = await response.json().catch(() => null)
    if (response.ok) return { ok: true, data: data as T }
    const raw = (data as { code?: unknown } | null)?.code
    const code =
      typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
    return { ok: false, code, message: 'Request failed.' }
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
}

export const myTickets = () => call<{ tickets: Ticket[] }>('/api/support')
export const sendSupport = (input: {
  ticketId?: string
  subject?: string
  body: string
}) => call<{ id: string }>('/api/support', input)
export const staffTickets = () =>
  call<{ tickets: Ticket[] }>('/api/admin/tickets')
export const staffReply = (input: {
  ticketId: string
  body?: string
  close?: boolean
}) => call<{ status: string }>('/api/admin/tickets', input)

export const supportSentence = (code: string): string =>
  code === 'too_many_requests'
    ? 'That is a lot of messages in a short time. Try again later.'
    : code === 'forbidden'
      ? 'Create a free account to write to support.'
      : code === 'validation_failed'
        ? 'Add a short subject and a message.'
        : 'That did not send. Nothing was lost. Try again.'
