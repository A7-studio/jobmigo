import { notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import {
  setResponseHeader,
  setResponseStatus,
} from '@tanstack/react-start/server'
import { z } from 'zod'
import type { OpenGroup, OpenJob, OpenJobList } from './open-jobs'

/** Public pages change once a day: let browsers and Cloudflare keep them a while. */
const CACHE = 'public, max-age=300, s-maxage=1800'

const listInput = z.object({
  group: z
    .string()
    .regex(/^[a-z0-9-]{1,80}$/)
    .optional(),
  page: z.number().int().min(1).max(200).default(1),
})

export const getOpenJobs = createServerFn({ method: 'GET' })
  .validator((input: unknown) => listInput.parse(input))
  .handler(async ({ data }): Promise<OpenJobList> => {
    const { readCatalogue } = await import('#/server/engine/client')
    const { DomainError } = await import('#/server/errors')
    const query = new URLSearchParams({ page: String(data.page) })
    if (data.group) query.set('group', data.group)
    try {
      const list = await readCatalogue<OpenJobList>(`/catalogue/jobs?${query}`)
      setResponseHeader('cache-control', CACHE)
      return list
    } catch (error) {
      if (error instanceof DomainError && error.status === 404) throw notFound()
      throw error
    }
  })

export const getOpenGroups = createServerFn({ method: 'GET' }).handler(
  async (): Promise<OpenGroup[]> => {
    const { readCatalogue } = await import('#/server/engine/client')
    return readCatalogue<OpenGroup[]>('/catalogue/groups')
  },
)

const jobInput = z.object({ key: z.string().regex(/^[0-9a-f]{12}$/) })

/** One job. A closed one still answers, with status 410 so search engines drop it. */
export const getOpenJob = createServerFn({ method: 'GET' })
  .validator((input: unknown) => jobInput.parse(input))
  .handler(async ({ data }): Promise<OpenJob> => {
    const { readCatalogue } = await import('#/server/engine/client')
    const { DomainError } = await import('#/server/errors')
    try {
      const job = await readCatalogue<OpenJob>(`/catalogue/jobs/${data.key}`)
      if (job.closedAt) setResponseStatus(410)
      else setResponseHeader('cache-control', CACHE)
      return job
    } catch (error) {
      if (error instanceof DomainError && error.status === 404) throw notFound()
      throw error
    }
  })
