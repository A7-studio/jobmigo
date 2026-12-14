import { and, asc, count, desc, eq, gt, inArray, ne } from 'drizzle-orm'
import { getDb } from './db/client'
import { supportMessage, supportTicket, user } from './db/schema'
import { track } from './analytics'
import { sendQuietly, supportReplyEmail } from './emails'
import {
  NotFoundError,
  PermissionDeniedError,
  TooManyRequestsError,
  ValidationFailedError,
  toResult,
} from './errors'
import { requireUser } from './identity'
import type { CurrentUser } from './identity'
import { assertPermission } from './permissions'
import type { Permission } from './permissions'

const MAX_BODY = 4000
const MAX_SUBJECT = 120
const MAX_BYTES = 16 * 1024
const NEW_PER_HOUR = 5
const MAX_MESSAGES = 40

export type SupportDeps = {
  requireUser?: (headers: Headers) => Promise<CurrentUser>
  requireStaff?: (headers: Headers) => Promise<{ id: string }>
  notify?: Parameters<typeof sendQuietly>[1]
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    },
  })
}

const failure = (error: unknown): Response => {
  const { status, code, message } = toResult(error)
  return json({ code, message }, status)
}

async function staffWith(
  headers: Headers,
  permission: Permission,
): Promise<{ id: string }> {
  const { auth } = await import('#/lib/auth')
  const session = await auth.api.getSession({ headers })
  return { id: (await assertPermission(session, permission)).userId }
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const text = await request.text()
    if (text.length > MAX_BYTES) throw new Error('large')
    const parsed: unknown = JSON.parse(text)
    if (typeof parsed !== 'object' || parsed === null) throw new Error('shape')
    return parsed as Record<string, unknown>
  } catch {
    throw new ValidationFailedError()
  }
}

const text = (raw: unknown, max: number): string => {
  if (typeof raw !== 'string') throw new ValidationFailedError()
  const value = raw.trim()
  if (!value || value.length > max) throw new ValidationFailedError()
  return value
}

async function withMessages(ticketIds: string[]) {
  if (ticketIds.length === 0) return new Map<string, Message[]>()
  const rows = await getDb()
    .select({
      ticketId: supportMessage.ticketId,
      fromStaff: supportMessage.fromStaff,
      body: supportMessage.body,
      createdAt: supportMessage.createdAt,
    })
    .from(supportMessage)
    .where(inArray(supportMessage.ticketId, ticketIds))
    .orderBy(asc(supportMessage.createdAt))
  const by = new Map<string, Message[]>()
  for (const { ticketId, ...m } of rows) {
    by.set(ticketId, [...(by.get(ticketId) ?? []), m])
  }
  return by
}
type Message = { fromStaff: boolean; body: string; createdAt: Date }

/** The signed-in person's own tickets, newest activity first. */
export async function handleMyTickets(
  request: Request,
  deps: SupportDeps = {},
): Promise<Response> {
  try {
    const me = await (deps.requireUser ?? requireUser)(request.headers)
    const tickets = await getDb()
      .select()
      .from(supportTicket)
      .where(eq(supportTicket.userId, me.id))
      .orderBy(desc(supportTicket.updatedAt))
      .limit(30)
    const messages = await withMessages(tickets.map((t) => t.id))
    return json({
      tickets: tickets.map((t) => ({
        id: t.id,
        subject: t.subject,
        status: t.status,
        updatedAt: t.updatedAt,
        messages: messages.get(t.id) ?? [],
      })),
    })
  } catch (error) {
    return failure(error)
  }
}

/** Start a ticket (with a subject) or add to one of your own (with its id). */
export async function handleSupportSend(
  request: Request,
  deps: SupportDeps = {},
): Promise<Response> {
  try {
    const me = await (deps.requireUser ?? requireUser)(request.headers)
    if (me.guest) throw new PermissionDeniedError('Create an account first.')
    const input = await readBody(request)
    const body = text(input.body, MAX_BODY)
    const db = getDb()
    if (input.ticketId === undefined) {
      const subject = text(input.subject, MAX_SUBJECT)
      const since = new Date(Date.now() - 60 * 60 * 1000)
      const recent = await db
        .select({ n: count() })
        .from(supportTicket)
        .where(
          and(
            eq(supportTicket.userId, me.id),
            gt(supportTicket.createdAt, since),
          ),
        )
      if ((recent.at(0)?.n ?? 0) >= NEW_PER_HOUR) {
        throw new TooManyRequestsError()
      }
      const [ticket] = await db
        .insert(supportTicket)
        .values({ userId: me.id, subject })
        .returning()
      await db
        .insert(supportMessage)
        .values({ ticketId: ticket.id, body, fromStaff: false })
      track(me.id, 'support_ticket_created')
      return json({ id: ticket.id }, 201)
    }
    const ticketId = text(input.ticketId, 40)
    const ticket = (
      await db
        .select()
        .from(supportTicket)
        .where(
          and(eq(supportTicket.id, ticketId), eq(supportTicket.userId, me.id)),
        )
    ).at(0)
    if (!ticket) throw new NotFoundError()
    const have = await db
      .select({ n: count() })
      .from(supportMessage)
      .where(eq(supportMessage.ticketId, ticket.id))
    if ((have.at(0)?.n ?? 0) >= MAX_MESSAGES) throw new TooManyRequestsError()
    await db
      .insert(supportMessage)
      .values({ ticketId: ticket.id, body, fromStaff: false })
    await db
      .update(supportTicket)
      .set({ status: 'open', updatedAt: new Date() })
      .where(eq(supportTicket.id, ticket.id))
    return json({ id: ticket.id }, 201)
  } catch (error) {
    return failure(error)
  }
}

/** Tickets waiting for staff first, then answered. Staff with `tickets.read`. */
export async function handleStaffTickets(
  request: Request,
  deps: SupportDeps = {},
): Promise<Response> {
  try {
    await (deps.requireStaff ?? ((h) => staffWith(h, 'tickets.read')))(
      request.headers,
    )
    const tickets = await getDb()
      .select({
        id: supportTicket.id,
        subject: supportTicket.subject,
        status: supportTicket.status,
        updatedAt: supportTicket.updatedAt,
        email: user.email,
      })
      .from(supportTicket)
      .innerJoin(user, eq(user.id, supportTicket.userId))
      .where(ne(supportTicket.status, 'closed'))
      .orderBy(desc(supportTicket.status), asc(supportTicket.updatedAt))
      .limit(50)
    const messages = await withMessages(tickets.map((t) => t.id))
    return json({
      tickets: tickets.map((t) => ({
        ...t,
        messages: messages.get(t.id) ?? [],
      })),
    })
  } catch (error) {
    return failure(error)
  }
}

/** Answer a ticket, and optionally close it. The person is told by email. `tickets.reply`. */
export async function handleStaffReply(
  request: Request,
  deps: SupportDeps = {},
): Promise<Response> {
  try {
    await (deps.requireStaff ?? ((h) => staffWith(h, 'tickets.reply')))(
      request.headers,
    )
    const input = await readBody(request)
    const ticketId = text(input.ticketId, 40)
    const db = getDb()
    const found = (
      await db
        .select({
          id: supportTicket.id,
          subject: supportTicket.subject,
          email: user.email,
        })
        .from(supportTicket)
        .innerJoin(user, eq(user.id, supportTicket.userId))
        .where(eq(supportTicket.id, ticketId))
    ).at(0)
    if (!found) throw new NotFoundError()
    const close = input.close === true
    if (input.body === undefined && close) {
      await db
        .update(supportTicket)
        .set({ status: 'closed', updatedAt: new Date() })
        .where(eq(supportTicket.id, found.id))
      return json({ status: 'closed' })
    }
    const body = text(input.body, MAX_BODY)
    await db
      .insert(supportMessage)
      .values({ ticketId: found.id, body, fromStaff: true })
    const status = close ? 'closed' : 'answered'
    await db
      .update(supportTicket)
      .set({ status, updatedAt: new Date() })
      .where(eq(supportTicket.id, found.id))
    await sendQuietly(
      supportReplyEmail({
        to: found.email,
        subject: found.subject,
        body,
        appUrl: process.env.BETTER_AUTH_URL ?? '',
      }),
      deps.notify,
    )
    return json({ status })
  } catch (error) {
    return failure(error)
  }
}
