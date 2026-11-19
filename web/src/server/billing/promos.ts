import { and, desc, eq, sql } from 'drizzle-orm'
import { getDb } from '../db/client'
import type { Db } from '../db/client'
import { paymentOrder, promoCode } from '../db/schema'
import { DomainError, ValidationFailedError } from '../errors'
import { discounted } from '#/lib/pricing'

export { discounted }

export type Promo = typeof promoCode.$inferSelect

export class PromoInvalidError extends DomainError {
  constructor() {
    super(
      422,
      'promo_invalid',
      'That code does not work. Check it, or pay the full price.',
    )
  }
}

const CODE = /^[A-Z0-9][A-Z0-9-]{2,23}$/

/** A code as people type it ("spring-25 ") in the form we keep ("SPRING-25"). */
export function cleanCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const code = raw.trim().toUpperCase()
  return CODE.test(code) ? code : null
}

/**
 * The promo a person may use now, or PromoInvalidError. It must be on, not past its date,
 * not used up, and not one this person has already paid with.
 */
export async function usablePromo(
  raw: unknown,
  userId: string,
  db: Db = getDb(),
  now: Date = new Date(),
): Promise<Promo> {
  const code = cleanCode(raw)
  if (!code) throw new PromoInvalidError()
  const rows = await db.select().from(promoCode).where(eq(promoCode.code, code))
  const promo = rows.at(0)
  if (
    !promo?.active ||
    (promo.expiresAt !== null && promo.expiresAt <= now) ||
    (promo.maxUses !== null && promo.usedCount >= promo.maxUses)
  ) {
    throw new PromoInvalidError()
  }
  const used = await db
    .select({ id: paymentOrder.id })
    .from(paymentOrder)
    .where(
      and(
        eq(paymentOrder.userId, userId),
        eq(paymentOrder.promoCode, code),
        eq(paymentOrder.status, 'granted'),
      ),
    )
  if (used.length > 0) throw new PromoInvalidError()
  return promo
}

/** Count one use, after the payment it was used on is granted. */
export async function countUse(code: string, db: Db = getDb()) {
  await db
    .update(promoCode)
    .set({ usedCount: sql`${promoCode.usedCount} + 1` })
    .where(eq(promoCode.code, code))
}

// Staff -----------------------------------------------------------------------

export type PromoInput = {
  code: string
  percentOff: number
  maxUses: number | null
  expiresAt: Date | null
  note: string
}

/** Check what staff typed for a new code. */
export function readPromoInput(
  body: Record<string, unknown>,
  now: Date = new Date(),
): PromoInput {
  const code = cleanCode(body.code)
  const pct = body.percentOff
  const max = body.maxUses ?? null
  const days = body.days ?? null
  const note = typeof body.note === 'string' ? body.note.trim() : ''
  const whole = (v: unknown, lo: number, hi: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi
  if (
    !code ||
    !whole(pct, 1, 90) ||
    (max !== null && !whole(max, 1, 100_000)) ||
    (days !== null && !whole(days, 1, 365)) ||
    note.length > 200
  ) {
    throw new ValidationFailedError()
  }
  return {
    code,
    percentOff: pct as number,
    maxUses: max as number | null,
    expiresAt:
      days === null
        ? null
        : new Date(now.getTime() + (days as number) * 86_400_000),
    note,
  }
}

export const listPromos = (db: Db = getDb()) =>
  db.select().from(promoCode).orderBy(desc(promoCode.createdAt)).limit(100)

export async function createPromo(
  input: PromoInput,
  db: Db = getDb(),
): Promise<Promo | null> {
  const rows = await db
    .insert(promoCode)
    .values(input)
    .onConflictDoNothing()
    .returning()
  return rows.at(0) ?? null
}

export async function setPromoActive(
  code: string,
  active: boolean,
  db: Db = getDb(),
): Promise<Promo | null> {
  const rows = await db
    .update(promoCode)
    .set({ active })
    .where(eq(promoCode.code, code))
    .returning()
  return rows.at(0) ?? null
}
