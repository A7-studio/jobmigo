import { track } from '../analytics'
import { callEngine } from '../engine/client'
import type { EngineCall } from '../engine/client'
import {
  NotFoundError,
  PermissionDeniedError,
  TooManyRequestsError,
  ValidationFailedError,
  toResult,
} from '../errors'
import { requireUser } from '../identity'
import { createRateLimiter } from '../rate-limit'
import type { RateLimiter } from '../rate-limit'
import { clientIp } from '../waitlist-api'
import {
  authenticate,
  createPairing,
  exchangePairing,
  listTokens,
  revokeToken,
} from './tokens'
import type { ExtensionUser } from './tokens'

const MAX_BODY = 4 * 1024
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HOST = /^[a-z0-9.-]{3,100}$/

/** Code attempts are limited as a whole: the code space is large, but not endless. */
const exchangeLimiter = createRateLimiter({ max: 30, windowMs: 10 * 60 * 1000 })
const exchangeByIp = createRateLimiter({ max: 8, windowMs: 10 * 60 * 1000 })
const pairingLimiter = createRateLimiter({ max: 10, windowMs: 60 * 60 * 1000 })

export type ExtensionDeps = {
  requireUser?: (headers: Headers) => Promise<{ id: string; guest?: boolean }>
  authenticate?: (headers: Headers) => Promise<ExtensionUser>
  fetchFn?: EngineCall['fetchFn']
  env?: EngineCall['env']
  exchangeLimiter?: RateLimiter
  exchangeByIp?: RateLimiter
  pairingLimiter?: RateLimiter
  trustProxy?: boolean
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

const failure = (error: unknown) => {
  const { status, code, message } = toResult(error)
  return json({ code, message }, status)
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text()
  if (text.length > MAX_BODY) throw new ValidationFailedError()
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>
    }
  } catch {
    // falls through
  }
  throw new ValidationFailedError()
}

/** The signed-in person on the website (cookie), who is not a guest. */
async function member(request: Request, deps: ExtensionDeps) {
  const who = await (deps.requireUser ?? requireUser)(request.headers)
  if (who.guest) {
    throw new PermissionDeniedError(
      'Create an account to connect the extension.',
    )
  }
  return who
}

/** The website asks for a code to show the person. */
export async function handlePairing(
  request: Request,
  deps: ExtensionDeps = {},
): Promise<Response> {
  try {
    const who = await member(request, deps)
    if (!(deps.pairingLimiter ?? pairingLimiter).take(who.id)) {
      throw new TooManyRequestsError()
    }
    const { code, expiresAt } = await createPairing(who.id)
    return json({ code, expiresAt: expiresAt.toISOString() }, 201)
  } catch (error) {
    return failure(error)
  }
}

/** The extension swaps the code the person typed in for a token. No cookie involved. */
export async function handleExchange(
  request: Request,
  deps: ExtensionDeps = {},
): Promise<Response> {
  try {
    const ip = clientIp(request.headers, deps.trustProxy)
    if (
      !(deps.exchangeLimiter ?? exchangeLimiter).take('all') ||
      (ip && !(deps.exchangeByIp ?? exchangeByIp).take(ip))
    ) {
      throw new TooManyRequestsError()
    }
    const body = await readJson(request)
    if (typeof body.code !== 'string' || body.code.length > 40) {
      throw new ValidationFailedError()
    }
    const label = typeof body.label === 'string' ? body.label : ''
    return json(await exchangePairing(body.code, label), 201)
  } catch (error) {
    return failure(error)
  }
}

export async function handleTokens(
  request: Request,
  deps: ExtensionDeps = {},
): Promise<Response> {
  try {
    const who = await member(request, deps)
    const rows = await listTokens(who.id)
    return json({
      browsers: rows.map((r) => ({
        id: r.id,
        label: r.label,
        createdAt: r.createdAt.toISOString(),
        lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
      })),
    })
  } catch (error) {
    return failure(error)
  }
}

export async function handleRevoke(
  request: Request,
  id: string,
  deps: ExtensionDeps = {},
): Promise<Response> {
  try {
    const who = await member(request, deps)
    if (!UUID.test(id)) throw new NotFoundError()
    await revokeToken(who.id, id)
    return new Response(null, { status: 204 })
  } catch (error) {
    return failure(error)
  }
}

const engineFor = (who: ExtensionUser, deps: ExtensionDeps) => ({
  userId: who.id,
  fetchFn: deps.fetchFn,
  env: deps.env,
})

type Fact = { status?: string }
const kept = <T extends Fact>(items: T[] | undefined): T[] =>
  (items ?? []).filter((item) => item.status !== 'extracted')

/**
 * What a form needs: the person's application details and the facts they have confirmed
 * or edited. A fact the model only proposed is never sent to the extension.
 */
export async function handleProfile(
  request: Request,
  deps: ExtensionDeps = {},
): Promise<Response> {
  try {
    const who = await (deps.authenticate ?? authenticate)(request.headers)
    const call = engineFor(who, deps)
    const [draft, details, usage] = await Promise.all([
      callEngine<Record<string, Fact[] | unknown> | null>('/internal/profile', {
        ...call,
      }).catch((error: unknown) => {
        if (toResult(error).status === 404) return null
        throw error
      }),
      callEngine('/internal/profile/details', call),
      callEngine('/internal/autofill/usage', call),
    ])
    const profile = draft
      ? {
          headline: draft.headline ?? null,
          summary: draft.summary ?? null,
          experiences: kept(draft.experiences as Fact[]),
          skills: kept(draft.skills as Fact[]),
          achievements: kept(draft.achievements as Fact[]),
          projects: kept(draft.projects as Fact[]),
          education: kept(draft.education as Fact[]),
        }
      : null
    return json({
      account: { name: who.name, email: who.email },
      profile,
      details,
      usage,
    })
  } catch (error) {
    return failure(error)
  }
}

export async function handleUsage(
  request: Request,
  deps: ExtensionDeps = {},
): Promise<Response> {
  try {
    const who = await (deps.authenticate ?? authenticate)(request.headers)
    return json(
      await callEngine('/internal/autofill/usage', engineFor(who, deps)),
    )
  } catch (error) {
    return failure(error)
  }
}

/** Count one form filled. Refused (429) when the person's allowance is used up. */
export async function handleFill(
  request: Request,
  deps: ExtensionDeps = {},
): Promise<Response> {
  try {
    const who = await (deps.authenticate ?? authenticate)(request.headers)
    const body = await readJson(request)
    if (typeof body.host !== 'string' || !HOST.test(body.host)) {
      throw new ValidationFailedError()
    }
    const result = await callEngine('/internal/autofill/fills', {
      ...engineFor(who, deps),
      method: 'POST',
      body: { host: body.host },
    })
    track(who.id, 'form_filled', { host: body.host })
    return json(result, 201)
  } catch (error) {
    return failure(error)
  }
}

/** The name and contact line printed on the CV: the account's own, from what they saved. */
export function contactLine(
  email: string,
  details: {
    phone?: string | null
    city?: string | null
    country?: string | null
  },
): string {
  const place = [details.city, details.country].filter(Boolean).join(', ')
  return [email, details.phone, place].filter(Boolean).join(' | ')
}

/**
 * The CV for the job open in the browser: the saved job at that address, as a PDF in
 * base64. Not matched is a normal answer (200), a free plan is the engine's 402.
 */
export async function handleResume(
  request: Request,
  deps: ExtensionDeps = {},
): Promise<Response> {
  try {
    const who = await (deps.authenticate ?? authenticate)(request.headers)
    const body = await readJson(request)
    if (typeof body.url !== 'string' || body.url.length > 2000) {
      throw new ValidationFailedError()
    }
    const call = engineFor(who, deps)
    const details = await callEngine<{
      phone?: string | null
      city?: string | null
      country?: string | null
    }>('/internal/profile/details', call)
    const name = who.name?.trim() || who.email.split('@')[0] || 'Candidate'
    const result = await callEngine('/internal/jobs/resume-for-url', {
      ...call,
      method: 'POST',
      body: {
        url: body.url,
        name: name.slice(0, 80),
        contact: contactLine(who.email, details).slice(0, 200),
      },
    })
    return json(result)
  } catch (error) {
    return failure(error)
  }
}

/**
 * After the person has submitted a form themselves: move the saved job at that page
 * address to Applied. A page that is not a saved job is a normal answer (matched false).
 */
export async function handleApplied(
  request: Request,
  deps: ExtensionDeps = {},
): Promise<Response> {
  try {
    const who = await (deps.authenticate ?? authenticate)(request.headers)
    const body = await readJson(request)
    if (typeof body.url !== 'string' || body.url.length > 2000) {
      throw new ValidationFailedError()
    }
    const result = await callEngine('/internal/jobs/applied-for-url', {
      ...engineFor(who, deps),
      method: 'POST',
      body: { url: body.url },
    })
    return json(result)
  } catch (error) {
    return failure(error)
  }
}

/**
 * A drafted answer to one open question on the form of a job the person saved. The
 * engine checks it against confirmed facts; this only passes the page address and the
 * question through. A free plan's limit or a missing profile come back as the engine's
 * own refusal.
 */
export async function handleAnswer(
  request: Request,
  deps: ExtensionDeps = {},
): Promise<Response> {
  try {
    const who = await (deps.authenticate ?? authenticate)(request.headers)
    const body = await readJson(request)
    if (
      typeof body.url !== 'string' ||
      body.url.length > 2000 ||
      typeof body.question !== 'string' ||
      body.question.trim().length < 3 ||
      body.question.length > 500
    ) {
      throw new ValidationFailedError()
    }
    const result = await callEngine('/internal/jobs/form-answer', {
      ...engineFor(who, deps),
      method: 'POST',
      body: { url: body.url, question: body.question.trim() },
    })
    return json(result)
  } catch (error) {
    return failure(error)
  }
}
