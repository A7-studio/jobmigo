import { eq } from 'drizzle-orm'
import { listOpportunities } from './admin/ai-training'
import { readKit } from './admin/sign-up-kit'
import { track } from './analytics'
import { getDb } from './db/client'
import type { Db } from './db/client'
import { authUser, user } from './db/schema'
import { callEngine } from './engine/client'
import type { EngineCall } from './engine/client'
import { loadStaff, requireUser } from './identity'
import { PermissionDeniedError, toResult } from './errors'

export type AccountDeps = {
  requireUser?: (
    headers: Headers,
  ) => Promise<{ id: string; authSubject?: string }>
  db?: Db
  fetchFn?: EngineCall['fetchFn']
  env?: EngineCall['env']
}

function json(body: unknown, status = 200, extra: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      ...extra,
    },
  })
}

function failure(error: unknown): Response {
  const { status, code, message } = toResult(error)
  return json({ code, message }, status)
}

/** Everything held for the signed-in person, as a file to save. */
export async function handleAccountExport(
  request: Request,
  deps: AccountDeps = {},
): Promise<Response> {
  try {
    const who = await (deps.requireUser ?? requireUser)(request.headers)
    const data = await callEngine('/internal/account/export', {
      userId: who.id,
      fetchFn: deps.fetchFn,
      env: deps.env,
      timeoutMs: 60_000,
    })
    // Kept by the web app, not the engine; only staff have any.
    const tracked = await listOpportunities(who.id, deps.db)
    const kit = await readKit(who.id, deps.db)
    const everything = {
      ...(data as object),
      ...(tracked.length ? { aiTraining: tracked } : {}),
      ...(kit.updatedAt ? { signUpKit: kit.kit } : {}),
    }
    const day = new Date().toISOString().slice(0, 10)
    return json(everything, 200, {
      'content-disposition': `attachment; filename="jobmigo-data-${day}.json"`,
    })
  } catch (error) {
    return failure(error)
  }
}

/**
 * Delete the signed-in person for good: their work in the engine (and their CV files)
 * first, then their account here. If the engine step fails nothing else is removed, so it
 * can be tried again. A staff account is not deleted from here.
 */
export async function handleAccountDelete(
  request: Request,
  deps: AccountDeps = {},
): Promise<Response> {
  try {
    const db = deps.db ?? getDb()
    const who = await (deps.requireUser ?? requireUser)(request.headers)
    if (await loadStaff(who.id, db)) {
      throw new PermissionDeniedError(
        'A staff account is removed by the owner, not from here.',
      )
    }
    const rows = await db.select().from(user).where(eq(user.id, who.id))
    const row = rows.at(0)
    await callEngine('/internal/account', {
      userId: who.id,
      method: 'DELETE',
      fetchFn: deps.fetchFn,
      env: deps.env,
      timeoutMs: 60_000,
    })
    await db.delete(user).where(eq(user.id, who.id))
    // The login, with its sessions and sign-in methods.
    const subject = row?.authSubject ?? who.authSubject
    if (subject) await db.delete(authUser).where(eq(authUser.id, subject))
    track(who.id, 'account_deleted')
    return new Response(null, { status: 204 })
  } catch (error) {
    return failure(error)
  }
}
