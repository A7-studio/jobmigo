import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { anonymous, emailOTP } from 'better-auth/plugins'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { getDb } from '#/server/db/client'
import {
  CODE_MINUTES,
  allowCode,
  clientAddressHeaders,
  hasAccount,
  looksLikeAddress,
  sendCode,
  takeSendFailure,
} from '#/server/sign-in-codes'
import { linkGuest, startGuestSweeper, sweepGuests } from '#/server/guests'
import { startLifecycleMailer } from '#/server/lifecycle'
import { startStaffDigest } from '#/server/staff-digest'
import { startServerAlerts } from '#/server/alerts'
import {
  authAccount,
  authSession,
  authUser,
  authVerification,
} from '#/server/db/schema'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing environment variable ${name}`)
  return value
}

const googleId = process.env.GOOGLE_CLIENT_ID
const googleSecret = process.env.GOOGLE_CLIENT_SECRET

export const googleEnabled = Boolean(googleId && googleSecret)

// Only Google and an emailed sign-in code are offered. Everything else is switched off.
const UNUSED_PATHS = [
  '/sign-up/email',
  '/sign-in/email',
  '/request-password-reset',
  '/reset-password',
  '/change-password',
  '/send-verification-email',
  '/verify-email',
  '/email-otp/check-verification-otp',
  '/email-otp/verify-email',
  '/email-otp/request-password-reset',
  '/email-otp/reset-password',
  '/email-otp/request-email-change',
  '/email-otp/change-email',
  '/forget-password/email-otp',
]
const SEND_CODE = '/email-otp/send-verification-otp'
const SIGN_IN_WITH_CODE = '/sign-in/email-otp'

export const auth = betterAuth({
  baseURL: required('BETTER_AUTH_URL'),
  secret: required('BETTER_AUTH_SECRET'),
  database: drizzleAdapter(getDb(), {
    provider: 'pg',
    schema: { authUser, authSession, authAccount, authVerification },
  }),
  user: { modelName: 'authUser' },
  // Long sessions mean fewer sign-in emails.
  session: { modelName: 'authSession', expiresIn: 30 * 24 * 60 * 60 },
  disabledPaths: UNUSED_PATHS,
  account: {
    modelName: 'authAccount',
    // "Continue with Google" joins an existing account with the same address, but only
    // when both Google and Jobmigo have confirmed that address.
    accountLinking: {
      enabled: true,
      trustedProviders: [],
      requireLocalEmailVerified: true,
    },
  },
  verification: { modelName: 'authVerification' },
  socialProviders:
    googleId && googleSecret
      ? { google: { clientId: googleId, clientSecret: googleSecret } }
      : {},
  // Which header names the caller's address depends on the deploy: see
  // clientAddressHeaders. A client-set header must never choose its own address.
  advanced: {
    ipAddress: { ipAddressHeaders: clientAddressHeaders() },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    // Each new guest costs a little, so one address cannot make many.
    customRules: { '/sign-in/anonymous': { window: 3600, max: 10 } },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === SIGN_IN_WITH_CODE) {
        // Only the address and the code are used. The screen never sends a name or a
        // picture, so a caller that does is refused rather than stored.
        const used = ctx.body as Record<string, unknown> | undefined
        if (
          !looksLikeAddress(used?.email) ||
          used.name !== undefined ||
          used.image !== undefined
        ) {
          throw new APIError('BAD_REQUEST', {
            code: 'INVALID_EMAIL',
            message: 'Enter a valid email address.',
          })
        }
        return
      }
      if (ctx.path !== SEND_CODE) return
      const body = ctx.body as { email?: unknown; type?: unknown } | undefined
      if (body?.type !== 'sign-in' || typeof body.email !== 'string') {
        throw new APIError('BAD_REQUEST', {
          message: 'Only sign-in codes are sent.',
        })
      }
      // Checked before anything is counted or kept, so odd input costs nothing.
      if (!looksLikeAddress(body.email)) {
        throw new APIError('BAD_REQUEST', {
          code: 'INVALID_EMAIL',
          message: 'Enter a valid email address.',
        })
      }
      const verdict = allowCode(body.email, await hasAccount(body.email))
      if (verdict === 'address') {
        throw new APIError('TOO_MANY_REQUESTS', {
          code: 'TOO_MANY_CODES',
          message: 'Too many codes for this address. Try again in an hour.',
        })
      }
      if (verdict === 'busy') {
        throw new APIError('TOO_MANY_REQUESTS', {
          code: 'CODES_BUSY',
          message: 'Sign-in codes are busy. Try again in a few minutes.',
        })
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path === SEND_CODE) {
        const { email } = ctx.body as { email: string }
        if (takeSendFailure(email)) {
          throw new APIError('SERVICE_UNAVAILABLE', {
            code: 'CODE_NOT_SENT',
            message: 'The code could not be sent.',
          })
        }
      }
      // Old guests are cleared out whenever a new one arrives. Never in the way.
      if (ctx.path === '/sign-in/anonymous') void sweepGuests().catch(() => 0)
    }),
  },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: CODE_MINUTES * 60,
      allowedAttempts: 3,
      storeOTP: 'hashed',
      sendVerificationOTP: ({ email, otp }) => sendCode(email, otp),
    }),
    anonymous({
      onLinkAccount: async ({ anonymousUser, newUser }) => {
        // A failure here must never stop someone signing up or in. The guest stays for
        // the daily sweep, and their sign-in goes ahead.
        try {
          await linkGuest(anonymousUser.user.id, newUser.user)
        } catch (error) {
          console.warn(
            JSON.stringify({
              level: 'warn',
              message: 'guest link failed',
              error: error instanceof Error ? error.name : 'unknown',
            }),
          )
        }
      },
    }),
    tanstackStartCookies(),
  ],
})

startServerAlerts()
startGuestSweeper()
startLifecycleMailer()
startStaffDigest()
