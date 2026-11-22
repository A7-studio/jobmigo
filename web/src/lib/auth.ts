import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { createAuthMiddleware } from 'better-auth/api'
import { anonymous } from 'better-auth/plugins'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { getDb } from '#/server/db/client'
import { resetEmail, sendQuietly, verifyEmail } from '#/server/emails'
import { linkGuest, startGuestSweeper, sweepGuests } from '#/server/guests'
import { startLifecycleMailer } from '#/server/lifecycle'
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

export const auth = betterAuth({
  baseURL: required('BETTER_AUTH_URL'),
  secret: required('BETTER_AUTH_SECRET'),
  database: drizzleAdapter(getDb(), {
    provider: 'pg',
    schema: { authUser, authSession, authAccount, authVerification },
  }),
  user: { modelName: 'authUser' },
  session: { modelName: 'authSession' },
  account: {
    modelName: 'authAccount',
    // "Continue with Google" joins an existing account with the same address, but only
    // when Google has verified it and the person confirmed it here too. Otherwise someone
    // could sign up with another person's address first and wait for them to arrive.
    accountLinking: {
      enabled: true,
      trustedProviders: [],
      requireLocalEmailVerified: true,
    },
  },
  verification: { modelName: 'authVerification' },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    resetPasswordTokenExpiresIn: 3600,
    // Not awaited: how long sending takes must not reveal whether an account exists.
    sendResetPassword: ({ user, url }) => {
      void sendQuietly(resetEmail({ to: user.email, url }))
      return Promise.resolve()
    },
  },
  // Confirming is encouraged, never required: nobody is locked out of their own jobs.
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: ({ user, url }) => {
      void sendQuietly(verifyEmail({ to: user.email, name: user.name, url }))
      return Promise.resolve()
    },
  },
  socialProviders:
    googleId && googleSecret
      ? { google: { clientId: googleId, clientSecret: googleSecret } }
      : {},
  // Behind Cloudflare the real address is in cf-connecting-ip. The server accepts
  // traffic from Cloudflare only (deploy/update-cloudflare-ips.sh), so it can be trusted.
  advanced: {
    ipAddress: { ipAddressHeaders: ['cf-connecting-ip', 'x-forwarded-for'] },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    // Each new guest costs a little, so one address cannot make many.
    customRules: { '/sign-in/anonymous': { window: 3600, max: 10 } },
  },
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      // Old guests are cleared out whenever a new one arrives. Never in the way.
      if (ctx.path === '/sign-in/anonymous') void sweepGuests().catch(() => 0)
    }),
  },
  plugins: [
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
