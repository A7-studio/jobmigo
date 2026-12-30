import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import {
  EXTRA_ANSWER_MAX,
  EXTRA_QUESTION_MAX,
  KIT_FIELDS,
  MAX_EXTRAS,
  kitFrom,
} from '#/lib/sign-up-kit'
import type { Kit } from '#/lib/sign-up-kit'
import { readBody } from '../body'
import { getDb } from '../db/client'
import type { Db } from '../db/client'
import { signUpKit } from '../db/schema'
import { asStaff, json } from './ai-training'
import type { AiTrainingDeps } from './ai-training'

const MAX_BODY_BYTES = 64 * 1024

const text = (max: number) => z.string().trim().max(max).default('')

const kitInput = z.object({
  ...Object.fromEntries(KIT_FIELDS.map((f) => [f.key, text(f.max)])),
  extras: z
    .array(
      z.object({
        question: text(EXTRA_QUESTION_MAX),
        answer: text(EXTRA_ANSWER_MAX),
      }),
    )
    .max(MAX_EXTRAS)
    .default([]),
})

/** One person's kit, or an empty one if they have not saved it yet. */
export async function readKit(
  userId: string,
  db: Db = getDb(),
): Promise<{ kit: Kit; updatedAt: string | null }> {
  const rows = await db
    .select({ answers: signUpKit.answers, updatedAt: signUpKit.updatedAt })
    .from(signUpKit)
    .where(eq(signUpKit.userId, userId))
  const row = rows.at(0)
  return {
    kit: kitFrom(row?.answers),
    updatedAt: row ? row.updatedAt.toISOString() : null,
  }
}

export const handleSignUpKitGet = (
  request: Request,
  deps: AiTrainingDeps = {},
) =>
  asStaff(request, deps, async (userId, db) => json(await readKit(userId, db)))

export const handleSignUpKitSave = (
  request: Request,
  deps: AiTrainingDeps = {},
) =>
  asStaff(request, deps, async (userId, db) => {
    const parsed = await readBody(request, kitInput, MAX_BODY_BYTES)
    // Questions left blank on both sides are dropped, not stored.
    const answers = kitFrom({
      ...parsed,
      extras: parsed.extras.filter((x) => x.question || x.answer),
    })
    await db
      .insert(signUpKit)
      .values({ userId, answers })
      .onConflictDoUpdate({
        target: signUpKit.userId,
        set: { answers, updatedAt: sql`now()` },
      })
    return json(await readKit(userId, db))
  })
