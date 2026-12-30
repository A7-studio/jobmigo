import { and, desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { KENYA, STATUSES, TIERS } from '#/lib/ai-training'
import { MAX_IMPORT, nameKey } from '#/lib/ai-training-import'
import { NO_STAGES, nextStages } from '#/lib/ai-training-stages'
import type { Entry, EntryInput } from '#/lib/ai-training'
import { readBody } from '../body'
import { getDb } from '../db/client'
import type { Db } from '../db/client'
import { aiOpportunity } from '../db/schema'
import { NotFoundError, ValidationFailedError, toResult } from '../errors'
import { assertPermission } from '../permissions'

const MAX_BODY_BYTES = 16 * 1024

const words = (max: number) => z.string().trim().max(max).default('')
const day = z.iso.date().nullable().default(null)

// Shown as a link, so only web addresses: never `javascript:` and the like.
const link = words(500).refine((u) => u === '' || /^https?:\/\/\S+$/i.test(u))

const input = z.object({
  platform: z.string().trim().min(1).max(80),
  role: words(160),
  status: z.enum(STATUSES),
  url: link,
  pay: words(120),
  nextStep: words(300),
  nextStepOn: day,
  appliedOn: day,
  interviewedOn: day,
  notes: words(4000),
  tier: z.enum(TIERS).nullable().default(null),
  kenya: z.enum(KENYA).default('unknown'),
  lastContactOn: day,
  assessmentDueOn: day,
}) satisfies z.ZodType<EntryInput>

const withId = input.extend({ id: z.uuid() })

export type AiTrainingDeps = {
  db?: Db
  requireStaff?: (headers: Headers) => Promise<{ id: string }>
}

/** The founder's own tool: admins and owners, who are the roles with `jobs.write`. */
async function staffOnly(headers: Headers): Promise<{ id: string }> {
  const { auth } = await import('#/lib/auth')
  const session = await auth.api.getSession({ headers })
  const staff = await assertPermission(session, 'jobs.write')
  return { id: staff.userId }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    },
  })
}

export async function asStaff(
  request: Request,
  deps: AiTrainingDeps,
  run: (userId: string, db: Db) => Promise<Response>,
): Promise<Response> {
  try {
    const staff = await (deps.requireStaff ?? staffOnly)(request.headers)
    return await run(staff.id, deps.db ?? getDb())
  } catch (error) {
    const { status, code, message } = toResult(error)
    return json({ code, message }, status)
  }
}

const columns = {
  id: aiOpportunity.id,
  platform: aiOpportunity.platform,
  role: aiOpportunity.role,
  status: aiOpportunity.status,
  url: aiOpportunity.url,
  pay: aiOpportunity.pay,
  nextStep: aiOpportunity.nextStep,
  nextStepOn: aiOpportunity.nextStepOn,
  appliedOn: aiOpportunity.appliedOn,
  interviewedOn: aiOpportunity.interviewedOn,
  notes: aiOpportunity.notes,
  tier: aiOpportunity.tier,
  kenya: aiOpportunity.kenya,
  lastContactOn: aiOpportunity.lastContactOn,
  assessmentDueOn: aiOpportunity.assessmentDueOn,
  updatedAt: aiOpportunity.updatedAt,
  firstReplyOn: aiOpportunity.firstReplyOn,
  assessedOn: aiOpportunity.assessedOn,
  passedOn: aiOpportunity.passedOn,
  failedOn: aiOpportunity.failedOn,
  workedOn: aiOpportunity.workedOn,
}

/** Today in Nairobi, YYYY-MM-DD: the day a stage is noted as reached. */
const todayHere = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' })

/** One person's entries, newest change first. */
export async function listOpportunities(
  userId: string,
  db: Db = getDb(),
): Promise<Entry[]> {
  const rows = await db
    .select(columns)
    .from(aiOpportunity)
    .where(eq(aiOpportunity.userId, userId))
    .orderBy(desc(aiOpportunity.updatedAt))
  return rows.map((r) => ({
    ...r,
    status: r.status as Entry['status'],
    tier: r.tier as Entry['tier'],
    kenya: r.kenya as Entry['kenya'],
    updatedAt: r.updatedAt.toISOString(),
  }))
}

const mine = (userId: string, id: string) =>
  and(eq(aiOpportunity.id, id), eq(aiOpportunity.userId, userId))

export const handleAiTrainingList = (
  request: Request,
  deps: AiTrainingDeps = {},
) =>
  asStaff(request, deps, async (userId, db) =>
    json({ entries: await listOpportunities(userId, db) }),
  )

export const handleAiTrainingCreate = (
  request: Request,
  deps: AiTrainingDeps = {},
) =>
  asStaff(request, deps, async (userId, db) => {
    const entry = await readBody(request, input, MAX_BODY_BYTES)
    const [made] = await db
      .insert(aiOpportunity)
      .values({
        ...entry,
        ...nextStages(null, entry.status, NO_STAGES, todayHere()),
        userId,
      })
      .returning({ id: aiOpportunity.id })
    return json(made, 201)
  })

export const handleAiTrainingUpdate = (
  request: Request,
  deps: AiTrainingDeps = {},
) =>
  asStaff(request, deps, async (userId, db) => {
    const { id, ...entry } = await readBody(request, withId, MAX_BODY_BYTES)
    return db.transaction(async (tx) => {
      const found = await tx
        .select(columns)
        .from(aiOpportunity)
        .where(mine(userId, id))
        .for('update')
      const had = found.at(0)
      if (!had) throw new NotFoundError()
      const stages = nextStages(
        had.status as Entry['status'],
        entry.status,
        {
          firstReplyOn: had.firstReplyOn,
          assessedOn: had.assessedOn,
          passedOn: had.passedOn,
          failedOn: had.failedOn,
          workedOn: had.workedOn,
        },
        todayHere(),
      )
      await tx
        .update(aiOpportunity)
        .set({ ...entry, ...stages, updatedAt: sql`now()` })
        .where(mine(userId, id))
      return json({ id })
    })
  })

export const handleAiTrainingDelete = (
  request: Request,
  deps: AiTrainingDeps = {},
) =>
  asStaff(request, deps, async (userId, db) => {
    const id = z.uuid().safeParse(new URL(request.url).searchParams.get('id'))
    if (!id.success) throw new ValidationFailedError()
    const gone = await db
      .delete(aiOpportunity)
      .where(mine(userId, id.data))
      .returning({ id: aiOpportunity.id })
    if (gone.length === 0) throw new NotFoundError()
    return new Response(null, { status: 204 })
  })

const importBody = z.object({
  rows: z
    .array(
      z.object({
        platform: z.string().trim().min(1).max(80),
        tier: z.enum(TIERS).nullable().default(null),
        url: link,
        status: z.enum(STATUSES).default('not_applied'),
        nextStep: words(300),
        notes: words(4000),
      }),
    )
    .min(1)
    .max(MAX_IMPORT),
})

/**
 * Add many platforms at once. A name already tracked is not added again; if it has no
 * tier yet and the row gives one, it gets that tier.
 */
export const handleAiTrainingImport = (
  request: Request,
  deps: AiTrainingDeps = {},
) =>
  asStaff(request, deps, async (userId, db) => {
    const { rows } = await readBody(request, importBody, 64 * 1024)
    const have = await db
      .select({
        id: aiOpportunity.id,
        platform: aiOpportunity.platform,
        tier: aiOpportunity.tier,
      })
      .from(aiOpportunity)
      .where(eq(aiOpportunity.userId, userId))
    const known = new Map<string, { id: string; tier: string | null }[]>()
    for (const h of have) {
      const key = nameKey(h.platform)
      known.set(key, [...(known.get(key) ?? []), h])
    }
    const fresh: (typeof rows)[number][] = []
    const tierIds: { id: string; tier: string }[] = []
    let skipped = 0
    for (const r of rows) {
      const key = nameKey(r.platform)
      if (key === '') continue
      const same = known.get(key)
      if (same) {
        const untiered = r.tier ? same.filter((s) => s.tier === null) : []
        for (const s of untiered) tierIds.push({ id: s.id, tier: r.tier! })
        skipped += untiered.length === 0 ? 1 : 0
        continue
      }
      known.set(key, [])
      fresh.push(r)
    }
    await db.transaction(async (tx) => {
      if (fresh.length > 0) {
        await tx.insert(aiOpportunity).values(
          fresh.map((r) => ({
            ...r,
            userId,
            // A step that comes with the row is to do now, so Today shows it.
            nextStepOn: r.nextStep ? sql`current_date` : null,
          })),
        )
      }
      for (const t of tierIds) {
        await tx
          .update(aiOpportunity)
          .set({ tier: t.tier, updatedAt: sql`now()` })
          .where(mine(userId, t.id))
      }
    })
    return json({ added: fresh.length, tiered: tierIds.length, skipped })
  })
