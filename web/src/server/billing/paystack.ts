import { createHmac, timingSafeEqual } from 'node:crypto'
import { DomainError } from '../errors'

type FetchLike = (input: string, init: RequestInit) => Promise<Response>
type Env = Record<string, string | undefined>

const API = 'https://api.paystack.co'
const TIMEOUT_MS = 15_000

export class BillingNotConfiguredError extends DomainError {
  constructor() {
    super(503, 'billing_not_configured', 'Payments are not switched on yet.')
  }
}

export class PaymentProviderError extends DomainError {
  constructor() {
    super(502, 'payment_unavailable', 'The payment service did not answer.')
  }
}

export function secretKey(env: Env = process.env): string {
  const key = env.PAYSTACK_SECRET_KEY?.trim()
  if (!key) throw new BillingNotConfiguredError()
  return key
}

async function call(
  path: string,
  init: RequestInit,
  deps: { fetchFn?: FetchLike; env?: Env },
): Promise<Record<string, unknown>> {
  const key = secretKey(deps.env)
  try {
    const response = await (deps.fetchFn ?? fetch)(`${API}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const body = (await response.json()) as {
      status?: boolean
      data?: Record<string, unknown>
    }
    if (!response.ok || body.status !== true || !body.data) {
      throw new PaymentProviderError()
    }
    return body.data
  } catch (error) {
    if (error instanceof DomainError) throw error
    throw new PaymentProviderError()
  }
}

/** Start a payment by the given channels, then send the person back to `callbackUrl`. */
export async function initializePayment(
  input: {
    email: string
    amountMinor: number
    currency: string
    reference: string
    callbackUrl: string
    channels?: string[]
  },
  deps: { fetchFn?: FetchLike; env?: Env } = {},
): Promise<{ url: string }> {
  const data = await call(
    '/transaction/initialize',
    {
      method: 'POST',
      body: JSON.stringify({
        email: input.email,
        amount: input.amountMinor,
        currency: input.currency,
        reference: input.reference,
        callback_url: input.callbackUrl,
        channels: input.channels ?? ['mobile_money', 'card'],
      }),
    },
    deps,
  )
  const url = data.authorization_url
  if (typeof url !== 'string' || !url.startsWith('https://')) {
    throw new PaymentProviderError()
  }
  return { url }
}

export type Verified = {
  status: string
  amountMinor: number
  currency: string
  reference: string
  providerId: string | null
}

/** Ask Paystack what really happened. Never trust a webhook body or a redirect alone. */
export async function verifyPayment(
  reference: string,
  deps: { fetchFn?: FetchLike; env?: Env } = {},
): Promise<Verified> {
  const data = await call(
    `/transaction/verify/${encodeURIComponent(reference)}`,
    { method: 'GET' },
    deps,
  )
  return {
    status: String(data.status ?? ''),
    amountMinor: Number(data.amount),
    currency: String(data.currency ?? ''),
    reference: String(data.reference ?? ''),
    providerId: data.id === undefined ? null : String(data.id),
  }
}

/** The older `x-paystack-signature` header: HMAC-SHA512 of the raw body with the secret key. */
export function signatureValid(
  rawBody: string,
  header: string | null,
  env: Env = process.env,
): boolean {
  if (!header) return false
  const expected = createHmac('sha512', secretKey(env))
    .update(rawBody)
    .digest('hex')
  const given = Buffer.from(header.trim().toLowerCase(), 'utf8')
  const wanted = Buffer.from(expected, 'utf8')
  return given.length === wanted.length && timingSafeEqual(given, wanted)
}

const SIGNATURE_TOLERANCE_SECONDS = 300

/**
 * The `Paystack-Signature` header (`t=<unix seconds>,v1=<key id>:<hex>`): HMAC-SHA512 of
 * `t.body` with the webhook signing secret. Old and new secrets both sign while one is
 * being replaced, so any matching `v1` counts; an old timestamp never does.
 */
function signedWithWebhookSecret(
  rawBody: string,
  header: string,
  secret: string,
  nowMs: number,
): boolean {
  const parts = header.split(',').map((part) => part.trim())
  const t = parts.find((part) => part.startsWith('t='))?.slice(2) ?? ''
  if (!/^\d+$/.test(t)) return false
  if (Math.abs(nowMs / 1000 - Number(t)) > SIGNATURE_TOLERANCE_SECONDS) {
    return false
  }
  const wanted = createHmac('sha512', secret)
    .update(`${t}.`)
    .update(rawBody)
    .digest()
  return parts.some((part) => {
    const hex = /^v1=[^:]*:([0-9a-f]{128})$/.exec(part)?.[1]
    return !!hex && timingSafeEqual(wanted, Buffer.from(hex, 'hex'))
  })
}

/**
 * Did Paystack send this webhook? A restricted key (`rk_`) signs nothing, so it relies on
 * `PAYSTACK_WEBHOOK_SECRET` (`whsec_`); a full secret key also verifies the older header.
 */
export function webhookTrusted(
  rawBody: string,
  headers: Headers,
  env: Env = process.env,
  nowMs: number = Date.now(),
): boolean {
  const key = secretKey(env)
  const secret = env.PAYSTACK_WEBHOOK_SECRET?.trim()
  const signed = headers.get('paystack-signature')
  if (secret && signed) {
    if (signedWithWebhookSecret(rawBody, signed, secret, nowMs)) return true
  }
  return (
    key.startsWith('sk_') &&
    signatureValid(rawBody, headers.get('x-paystack-signature'), env)
  )
}
