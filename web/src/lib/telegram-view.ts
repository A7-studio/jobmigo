/** Pure rules for the Telegram search page: the inputs, and a job drafted from a post. */

import type { TelegramPost } from './telegram-api'

export const MAX_CHANNELS = 20
export const MAX_KEYWORDS = 8
export const DEFAULT_KEYWORDS = 'web3, remote'

const CHANNEL = /^[A-Za-z][A-Za-z0-9_]{4,31}$/

/** Names typed as `@name`, `t.me/name` or `name`, one per line or comma, as clean names. */
export function parseChannels(raw: string): { names: string[]; bad: string[] } {
  const names: string[] = []
  const bad: string[] = []
  for (const part of raw.split(/[\n,]/)) {
    const item = part.trim()
    if (item === '') continue
    const name =
      item
        .replace(/^https?:\/\//i, '')
        .replace(/^(www\.)?t\.me\/(s\/)?/i, '')
        .replace(/^@/, '')
        .split(/[/?]/)[0] ?? ''
    if (CHANNEL.test(name)) {
      if (!names.some((n) => n.toLowerCase() === name.toLowerCase())) {
        names.push(name)
      }
    } else {
      bad.push(item)
    }
  }
  return { names, bad }
}

export function parseKeywords(raw: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of raw.split(/[\n,]/)) {
    const word = part.replace(/\s+/g, ' ').trim()
    if (word.length < 2 || seen.has(word.toLowerCase())) continue
    seen.add(word.toLowerCase())
    out.push(word.slice(0, 40))
  }
  return out
}

export type SearchCheck =
  | { ok: true; channels: string[]; keywords: string[] }
  | { ok: false; error: string }

export function checkSearch(channels: string, keywords: string): SearchCheck {
  const parsed = parseChannels(channels)
  if (parsed.bad.length > 0) {
    return {
      ok: false,
      error: `“${parsed.bad[0]}” is not a channel name. Use names like web3_jobs or t.me/web3_jobs.`,
    }
  }
  if (parsed.names.length === 0) {
    return { ok: false, error: 'Add at least one public channel to search.' }
  }
  if (parsed.names.length > MAX_CHANNELS) {
    return { ok: false, error: `Use ${MAX_CHANNELS} channels or fewer.` }
  }
  const words = parseKeywords(keywords)
  if (words.length === 0) {
    return { ok: false, error: 'Add at least one word to look for.' }
  }
  if (words.length > MAX_KEYWORDS) {
    return { ok: false, error: `Use ${MAX_KEYWORDS} words or fewer.` }
  }
  return { ok: true, channels: parsed.names, keywords: words }
}

/** A company for a post, only when the post says it ("Company: Acme", "hiring at Acme"). */
export function guessCompany(text: string): string {
  const found =
    /(?:company|employer)\s*[:-]\s*([^\n,.;|]{2,60})/i.exec(text) ??
    /\b(?:hiring|join us|work)\s+at\s+([A-Z][^\n,.;|!]{1,50})/.exec(text)
  return found?.[1]?.trim() ?? ''
}

/** What to start the saved job from; the person fixes it before saving. */
export function jobDraft(post: TelegramPost): {
  title: string
  company: string
  text: string
  url: string
} {
  return {
    title: post.title,
    company: guessCompany(post.text),
    text: post.text,
    url: post.url,
  }
}

/** The recruiter to save with the job: the first Telegram handle, else none. */
export function firstHandle(post: TelegramPost): {
  name: string
  link: string
} | null {
  const person = post.people.find((p) => p.kind === 'telegram')
  return person ? { name: person.value, link: person.link } : null
}

export function whenPosted(iso: string | null, now: Date = new Date()): string {
  if (iso === null) return ''
  const days = Math.floor(
    (now.getTime() - new Date(iso).getTime()) / 86_400_000,
  )
  if (Number.isNaN(days)) return ''
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  return `${days} days ago`
}
