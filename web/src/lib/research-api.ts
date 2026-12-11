import type { Result } from './profile-api'

type Deps = { fetchFn?: typeof fetch }

export type ContactSource = 'manual' | 'hunter'
export type MessageKind =
  'intro' | 'referral' | 'follow_up' | 'check_back' | 'feedback'
export type Channel = 'email' | 'linkedin' | 'other'

export type Contact = {
  id: string
  name: string
  role: string | null
  email: string | null
  /** Hunter's confidence in the address, 0 to 100; null for one typed by hand. */
  emailConfidence: number | null
  link: string | null
  source: ContactSource
  sourceUrl: string | null
  confirmed: boolean
  note: string
}

export type Brief = {
  summary: string
  points: { text: string; quote: string }[]
  questions: string[]
}

export type Message = {
  id: string
  contactId: string | null
  kind: MessageKind
  channel: Channel
  subject: string | null
  body: string
  sources: { label: string; kind: string; id: string }[]
  flags: string[]
  numbers: string[]
  edited: boolean
  status: 'draft' | 'sent'
  sentAt: string | null
  repliedAt: string | null
  createdAt: string
}

export type Research = {
  brief: Brief | null
  contacts: Contact[]
  outreach: Message[]
  hunter: { available: boolean; used: number; limit: number }
}

export type NewContact = {
  name: string
  role?: string
  email?: string
  link?: string
}

const SAFE_CODE = /^[a-z][a-z_]{0,49}$/

/** One call to our own API. An HTTP error becomes `{ ok: false, code }`; it never throws. */
async function call<T>(
  path: string,
  init: RequestInit,
  deps: Deps,
): Promise<Result<T>> {
  const fetchFn = deps.fetchFn ?? fetch
  let response: Response
  try {
    response = await fetchFn(path, { credentials: 'same-origin', ...init })
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
  if (response.status === 204) return { ok: true, data: undefined as T }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return { ok: false, code: 'unexpected', message: 'Unexpected response.' }
  }
  if (response.ok) return { ok: true, data: body as T }
  const raw = (body as { code?: unknown } | null)?.code
  const code =
    typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
  return { ok: false, code, message: 'Request failed.' }
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

const base = (jobId: string) => `/api/jobs/${encodeURIComponent(jobId)}`

export const getResearch = (jobId: string, deps: Deps = {}) =>
  call<Research>(`${base(jobId)}/research`, { method: 'GET' }, deps)

export const makeBrief = (jobId: string, deps: Deps = {}) =>
  call<Brief>(`${base(jobId)}/research/brief`, { method: 'POST' }, deps)

export const findContacts = (jobId: string, deps: Deps = {}) =>
  call<Contact[]>(`${base(jobId)}/research/find`, { method: 'POST' }, deps)

export const addContact = (
  jobId: string,
  contact: NewContact,
  deps: Deps = {},
) =>
  call<Contact>(`${base(jobId)}/research/contacts`, json('POST', contact), deps)

export const changeContact = (
  jobId: string,
  contactId: string,
  change: Partial<NewContact> & {
    confirmed?: boolean
    note?: string
    role?: string | null
    email?: string | null
    link?: string | null
  },
  deps: Deps = {},
) =>
  call<Contact>(
    `${base(jobId)}/research/contacts/${encodeURIComponent(contactId)}`,
    json('PATCH', change),
    deps,
  )

export const removeContact = (
  jobId: string,
  contactId: string,
  deps: Deps = {},
) =>
  call<undefined>(
    `${base(jobId)}/research/contacts/${encodeURIComponent(contactId)}`,
    { method: 'DELETE' },
    deps,
  )

export const draftMessage = (
  jobId: string,
  contactId: string,
  options: { kind: MessageKind; channel: Channel; referredBy?: string },
  deps: Deps = {},
) =>
  call<Message>(
    `${base(jobId)}/research/contacts/${encodeURIComponent(contactId)}/draft`,
    json('POST', options),
    deps,
  )

export const changeMessage = (
  jobId: string,
  messageId: string,
  change: {
    body?: string
    subject?: string
    status?: 'draft' | 'sent'
    replied?: boolean
  },
  deps: Deps = {},
) =>
  call<Message>(
    `${base(jobId)}/outreach/${encodeURIComponent(messageId)}`,
    json('PATCH', change),
    deps,
  )

export const removeMessage = (
  jobId: string,
  messageId: string,
  deps: Deps = {},
) =>
  call<undefined>(
    `${base(jobId)}/outreach/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' },
    deps,
  )
