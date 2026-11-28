import type { Result } from './profile-api'

export type UsageItem = {
  workflow: string
  label: string
  used: number
  limit: number
  usedWhole: number
  limitWhole: number
}
export type Usage = {
  plan: string
  until: string | null
  month: string
  /** When the next allowance starts; null when the running pass brings no more. */
  renewsAt: string | null
  items: UsageItem[]
}

export async function getUsage(
  deps: { fetchFn?: typeof fetch } = {},
): Promise<Result<Usage>> {
  const fetchFn = deps.fetchFn ?? fetch
  try {
    const response = await fetchFn('/api/usage', { credentials: 'same-origin' })
    if (!response.ok) {
      return { ok: false, code: 'unexpected', message: 'Request failed.' }
    }
    return { ok: true, data: (await response.json()) as Usage }
  } catch {
    return { ok: false, code: 'network', message: 'Network error.' }
  }
}

/** When the allowance on screen is followed by a new one, in plain words. */
export function renewalNote(usage: Usage): string {
  if (usage.renewsAt === null) {
    return 'No new allowance starts before your pass ends.'
  }
  const date = new Date(usage.renewsAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
  })
  return `A new allowance starts on ${date}.`
}

/** "12 of 60", or "Unlimited" never: every plan has a limit. */
export const usedOf = (item: UsageItem): string =>
  `${item.usedWhole} of ${item.limitWhole}`

/** How full a bar is, from 0 to 100. */
export const fillPercent = (item: UsageItem): number =>
  item.limit <= 0
    ? 100
    : Math.min(100, Math.round((item.used / item.limit) * 100))

const PLAN_NAMES: Record<string, string> = {
  starter: 'Starter pass',
  plus: 'Plus pass',
  ke_pro: 'Pro pass',
  week: '7-day pass',
  pro: 'Global pass',
}

export const planName = (plan: string): string =>
  PLAN_NAMES[plan] ?? 'Free plan'
