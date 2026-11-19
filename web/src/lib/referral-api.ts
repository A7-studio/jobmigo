import type { Result } from './profile-api'

export type Invite = {
  code: string
  link: string
  days: number
  joined: number
  rewarded: number
}

const KEY = 'jm_ref'
const KEEP_MS = 30 * 86_400_000
const REF = /^[A-HJ-NP-Z2-9]{8}$/

/** Remember an invite code from the address (?ref=), for when the person signs up. */
export function rememberRef(search: string, now = Date.now()) {
  const code = new URLSearchParams(search).get('ref')?.trim().toUpperCase()
  if (!code || !REF.test(code)) return
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, at: now }))
  } catch {
    // storage blocked: the invite is lost, nothing else
  }
}

export function storedRef(now = Date.now()): string | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as { code?: unknown; at?: unknown }
    if (
      typeof value.code === 'string' &&
      REF.test(value.code) &&
      typeof value.at === 'number' &&
      now - value.at < KEEP_MS
    ) {
      return value.code
    }
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
  return null
}

export function forgetRef() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}

export async function getInvite(): Promise<Result<Invite>> {
  try {
    const response = await fetch('/api/referral', {
      credentials: 'same-origin',
    })
    const body = (await response.json()) as Invite & { code: string }
    return response.ok
      ? { ok: true, data: body }
      : { ok: false, code: 'unexpected', message: 'Request failed.' }
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
}

/** Tell the server which invite link this new account came from. Once. */
export async function claimStoredRef(): Promise<void> {
  const code = storedRef()
  if (!code) return
  try {
    const response = await fetch('/api/referral/claim', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code }),
    })
    if (response.ok) forgetRef()
  } catch {
    // tried again on the next visit
  }
}
