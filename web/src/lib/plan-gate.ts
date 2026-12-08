import { PLAN_TITLE, QUOTA_TITLE } from './quota'

/**
 * Refusals that mean "your plan stops you here". Whatever screen the action is on, they
 * open one dialog, so the person never clicks and sees nothing happen.
 */
export type Gate = 'plan_required' | 'quota_reached' | 'guest_limit'

export const GATES: Record<
  Gate,
  { title: string; body: string; action: string; to: '/billing' | '/sign-up' }
> = {
  plan_required: {
    title: PLAN_TITLE,
    body: 'Your current plan does not include this. The passes show what each one unlocks.',
    action: 'See the passes',
    to: '/billing',
  },
  quota_reached: {
    title: QUOTA_TITLE,
    body: 'You have used all of this on your current plan. See when it renews, or get a pass with more.',
    action: 'See the passes',
    to: '/billing',
  },
  guest_limit: {
    title: 'Create a free account',
    body: 'Guests cannot do this. A free account keeps your work and lets you carry on.',
    action: 'Create a free account',
    to: '/sign-up',
  },
}

/** The gate in a refusal code, or in an error that carries one as `code` or message. */
export function gateOf(refusal: unknown): Gate | null {
  const code =
    typeof refusal === 'string'
      ? refusal
      : refusal instanceof Error
        ? ((refusal as { code?: unknown }).code ?? refusal.message)
        : null
  return typeof code === 'string' && Object.hasOwn(GATES, code)
    ? (code as Gate)
    : null
}

const listeners = new Set<(gate: Gate) => void>()

export function onPlanGate(listener: (gate: Gate) => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Open the dialog if this refusal is a plan limit; anything else is left to the screen. */
export function showPlanGate(refusal: unknown): void {
  const gate = gateOf(refusal)
  if (gate) listeners.forEach((listener) => listener(gate))
}
