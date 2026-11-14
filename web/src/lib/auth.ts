import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { createAuthMiddleware } from 'better-auth/api'
import { anonymous } from 'better-auth/plugins'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { getDb } from '#/server/db/client'
import { linkGuest, sweepGuests } from '#/server/guests'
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
  account: { modelName: 'authAccount', accountLinking: { enabled: false } },
  verification: { modelName: 'authVerification' },
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  socialProviders:
    googleId && googleSecret
      ? { google: { clientId: googleId, clientSecret: googleSecret } }
      : {},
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
        await linkGuest(anonymousUser.user.id, newUser.user)
      },
    }),
    tanstackStartCookies(),
  ],
})
