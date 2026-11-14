import type { Result } from './profile-api'

type Deps = { fetchFn?: typeof fetch }

export type TelegramPerson = {
  kind: 'telegram' | 'email'
  value: string
  link: string
}

export type TelegramPost = {
  channel: string
  postId: number
  url: string
  postedAt: string | null
  title: string
  text: string
  matched: string[]
  people: TelegramPerson[]
}

export type TelegramResult = { posts: TelegramPost[]; problems: string[] }

const SAFE_CODE = /^[a-z][a-z_]{0,49}$/

export async function searchTelegram(
  query: { channels: string[]; keywords: string[]; days: number },
  deps: Deps = {},
): Promise<Result<TelegramResult>> {
  const fetchFn = deps.fetchFn ?? fetch
  let response: Response
  try {
    response = await fetchFn('/api/admin/telegram-search', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(query),
    })
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return { ok: false, code: 'unexpected', message: 'Unexpected response.' }
  }
  if (response.ok) return { ok: true, data: body as TelegramResult }
  const raw = (body as { code?: unknown } | null)?.code
  const code =
    typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : 'unexpected'
  return { ok: false, code, message: 'Request failed.' }
}
