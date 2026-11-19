import { createHash, randomBytes, randomInt } from 'node:crypto'
import { and, asc, desc, eq, gt, isNull, lt, or, sql } from 'drizzle-orm'
import { track } from '../analytics'
import { getDb } from '../db/client'
import type { Db } from '../db/client'
import { extensionPairing, extensionToken, user } from '../db/schema'
import {
  NotFoundError,
  UnauthorizedError,
  ValidationFailedError,
} from '../errors'

/** How long a pairing code works. */
export const PAIRING_MS = 10 * 60 * 1000
/** Connected browsers a person can have at once; connecting another removes the oldest. */
export const MAX_TOKENS = 5
const TOKEN_PREFIX = 'jmx_'
// No 0/O, 1/I/L: a code read off a screen and typed by hand must not be misread.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 8
const TOUCH_AFTER_MS = 60 * 1000

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex')

/** Codes are typed by people: ignore case, spaces and dashes. */
export function normaliseCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '')
}

const newCode = () =>
  Array.from(
    { length: CODE_LENGTH },
    () => ALPHABET[randomInt(ALPHABET.length)],
  ).join('')

export type Clock = () => Date

/** Make a one-time code for the signed-in person. Older unused codes stop working. */
export async function createPairing(
  userId: string,
  db: Db = getDb(),
  now: Clock = () => new Date(),
): Promise<{ code: string; expiresAt: Date }> {
  const at = now()
  const code = newCode()
  const expiresAt = new Date(at.getTime() + PAIRING_MS)
  await db
    .delete(extensionPairing)
    .where(
      and(
        eq(extensionPairing.userId, userId),
        or(isNull(extensionPairing.usedAt), lt(extensionPairing.expiresAt, at)),
      ),
    )
  await db
    .insert(extensionPairing)
    .values({ userId, codeHash: sha256(code), expiresAt })
  return { code, expiresAt }
}

/**
 * Swap a pairing code for a token. The code is used up in one atomic update, so two
 * requests cannot both win it. Wrong, used and expired codes look identical.
 */
export async function exchangePairing(
  rawCode: string,
  label: string,
  db: Db = getDb(),
  now: Clock = () => new Date(),
): Promise<{ token: string }> {
  const at = now()
  const code = normaliseCode(rawCode)
  if (code.length !== CODE_LENGTH) throw new ValidationFailedError()
  const claimed = await db
    .update(extensionPairing)
    .set({ usedAt: at })
    .where(
      and(
        eq(extensionPairing.codeHash, sha256(code)),
        isNull(extensionPairing.usedAt),
        gt(extensionPairing.expiresAt, at),
      ),
    )
    .returning({ userId: extensionPairing.userId })
  const owner = claimed.at(0)
  if (!owner) {
    throw new ValidationFailedError(
      'That code is not valid or has expired. Make a new one in Jobmigo.',
    )
  }
  const token = TOKEN_PREFIX + randomBytes(32).toString('base64url')
  await db.insert(extensionToken).values({
    userId: owner.userId,
    tokenHash: sha256(token),
    label: label.trim().slice(0, 60) || 'Browser extension',
  })
  // Keep the newest few; the oldest connection stops working.
  const live = await db
    .select({ id: extensionToken.id })
    .from(extensionToken)
    .where(
      and(
        eq(extensionToken.userId, owner.userId),
        isNull(extensionToken.revokedAt),
      ),
    )
    .orderBy(desc(extensionToken.createdAt), asc(extensionToken.id))
  for (const old of live.slice(MAX_TOKENS)) {
    await db
      .update(extensionToken)
      .set({ revokedAt: at })
      .where(eq(extensionToken.id, old.id))
  }
  track(owner.userId, 'extension_connected')
  return { token }
}

export type ExtensionUser = {
  id: string
  email: string
  name: string | null
  tokenId: string
}

/** The person a request's bearer token belongs to. Revoked and unknown tokens are 401. */
export async function authenticate(
  headers: Headers,
  db: Db = getDb(),
  now: Clock = () => new Date(),
): Promise<ExtensionUser> {
  const header = headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token.startsWith(TOKEN_PREFIX) || token.length > 200) {
    throw new UnauthorizedError('Connect the extension to your account.')
  }
  const rows = await db
    .select({
      tokenId: extensionToken.id,
      userId: user.id,
      email: user.email,
      name: user.displayName,
      status: user.status,
      lastUsedAt: extensionToken.lastUsedAt,
    })
    .from(extensionToken)
    .innerJoin(user, eq(user.id, extensionToken.userId))
    .where(
      and(
        eq(extensionToken.tokenHash, sha256(token)),
        isNull(extensionToken.revokedAt),
      ),
    )
  const row = rows.at(0)
  if (!row || row.status !== 'active') {
    throw new UnauthorizedError('Connect the extension to your account.')
  }
  const at = now()
  if (
    !row.lastUsedAt ||
    at.getTime() - row.lastUsedAt.getTime() > TOUCH_AFTER_MS
  ) {
    await db
      .update(extensionToken)
      .set({ lastUsedAt: at })
      .where(eq(extensionToken.id, row.tokenId))
  }
  return {
    id: row.userId,
    email: row.email,
    name: row.name,
    tokenId: row.tokenId,
  }
}

export type ConnectedBrowser = {
  id: string
  label: string
  createdAt: Date
  lastUsedAt: Date | null
}

export async function listTokens(
  userId: string,
  db: Db = getDb(),
): Promise<ConnectedBrowser[]> {
  return db
    .select({
      id: extensionToken.id,
      label: extensionToken.label,
      createdAt: extensionToken.createdAt,
      lastUsedAt: extensionToken.lastUsedAt,
    })
    .from(extensionToken)
    .where(
      and(eq(extensionToken.userId, userId), isNull(extensionToken.revokedAt)),
    )
    .orderBy(desc(extensionToken.createdAt))
}

/** Disconnect one browser. Someone else's token is the same 404 as a missing one. */
export async function revokeToken(
  userId: string,
  tokenId: string,
  db: Db = getDb(),
  now: Clock = () => new Date(),
): Promise<void> {
  const done = await db
    .update(extensionToken)
    .set({ revokedAt: now() })
    .where(
      and(
        eq(extensionToken.id, tokenId),
        eq(extensionToken.userId, userId),
        isNull(extensionToken.revokedAt),
      ),
    )
    .returning({ id: extensionToken.id })
  if (done.length === 0) throw new NotFoundError()
}

/** Remove codes that can no longer be used. Safe to run any time. */
export async function sweepPairings(
  db: Db = getDb(),
  now: Clock = () => new Date(),
): Promise<void> {
  await db
    .delete(extensionPairing)
    .where(
      or(
        lt(extensionPairing.expiresAt, now()),
        sql`${extensionPairing.usedAt} is not null`,
      ),
    )
}
