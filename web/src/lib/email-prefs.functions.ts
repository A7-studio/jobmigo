import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { z } from 'zod'

export type EmailPrefs = { digest: boolean; news: boolean }

export const getEmailPrefsFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<EmailPrefs> => {
    const { requireUser } = await import('#/server/identity')
    const me = await requireUser(getRequestHeaders())
    return { digest: me.emailDigest, news: me.emailNews }
  },
)

const prefsSchema = z.object({ digest: z.boolean(), news: z.boolean() })

export const setEmailPrefsFn = createServerFn({ method: 'POST' })
  .validator((input: unknown) => prefsSchema.parse(input))
  .handler(async ({ data }): Promise<EmailPrefs> => {
    const { requireUser } = await import('#/server/identity')
    const { getDb } = await import('#/server/db/client')
    const { user } = await import('#/server/db/schema')
    const { eq } = await import('drizzle-orm')
    const me = await requireUser(getRequestHeaders())
    await getDb()
      .update(user)
      .set({ emailDigest: data.digest, emailNews: data.news })
      .where(eq(user.id, me.id))
    return data
  })

const tokenSchema = z.object({ token: z.string().max(300) })

export const unsubscribeEmailFn = createServerFn({ method: 'POST' })
  .validator((input: unknown) => tokenSchema.parse(input))
  .handler(async ({ data }) => {
    const { unsubscribe } = await import('#/server/lifecycle')
    return unsubscribe(data.token)
  })
