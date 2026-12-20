import { getDb } from './db/client'
import type { Db } from './db/client'
import { NotFoundError, PermissionDeniedError } from './errors'
import { loadStaff } from './identity'
import { requirePermission } from './permissions'
import { forward } from './profile/http'
import type { ProfileHttpDeps } from './profile/http'

/**
 * The apply queue is private while it is tried out. Someone without access is told "not
 * found", the same as for an address that does not exist.
 */
export async function requireApplyQueue(
  userId: string,
  db: Db = getDb(),
): Promise<void> {
  const staff = await loadStaff(userId, db)
  if (!staff?.permissions.includes('apply_queue.use')) throw new NotFoundError()
}

async function ownerOnly(headers: Headers): Promise<{ id: string }> {
  try {
    const staff = await requirePermission(headers, 'apply_queue.use')
    return { id: staff.userId }
  } catch (error) {
    if (error instanceof PermissionDeniedError) throw new NotFoundError()
    throw error
  }
}

/** The jobs ready to apply to, for the website. */
export const handleApplyQueue = (
  request: Request,
  deps: ProfileHttpDeps = {},
): Promise<Response> =>
  forward(
    request,
    { ...deps, requireUser: deps.requireUser ?? ownerOnly },
    { method: 'GET', path: '/internal/jobs/apply-queue' },
  )
