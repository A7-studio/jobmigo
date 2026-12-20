import type { ApiResult } from './api'

/** One job from the apply queue, as the Jobmigo API sends it. */
export type QueueJob = {
  jobId: string
  title: string
  company: string
  url: string
  fixFirst: boolean
}

export type QueueState = {
  current: QueueJob | null
  /** The form the person confirmed for the current job. */
  formUrl: string | null
  /** The tab that form was filled in. */
  tabId: number | null
  skipped: string[]
}

export const EMPTY: QueueState = {
  current: null,
  formUrl: null,
  tabId: null,
  skipped: [],
}

export type QueueDeps = {
  load: () => Promise<QueueState>
  save: (state: QueueState) => Promise<void>
  list: () => Promise<ApiResult<QueueJob[]>>
  link: (jobId: string, url: string) => Promise<ApiResult<unknown>>
  applied: (url: string) => Promise<ApiResult<{ matched: boolean }>>
  /** Open an address: in the given tab, or a new one. */
  open: (url: string, tabId: number | null) => Promise<void>
}

export type Next = { job: QueueJob | null }

const failed = <T>(code: string): ApiResult<T> => ({
  ok: false,
  code,
  status: 0,
})

const isWeb = (url: string) => /^https?:\/\//i.test(url)

/**
 * Where the person is in the queue. It opens postings and remembers which job is being
 * applied to; filling and submitting happen on the page, and submitting is always theirs.
 */
export function createQueue(deps: QueueDeps) {
  async function begin(
    job: QueueJob,
    skipped: string[],
    tabId: number | null,
  ): Promise<ApiResult<Next>> {
    await deps.save({ ...EMPTY, current: job, skipped })
    await deps.open(job.url, tabId)
    return { ok: true, data: { job } }
  }

  return {
    async start(jobId: string): Promise<ApiResult<Next>> {
      const list = await deps.list()
      if (!list.ok) return list
      const job = list.data.find((j) => j.jobId === jobId)
      if (!job || job.fixFirst || !isWeb(job.url)) return failed('not_found')
      return begin(job, [], null)
    },

    /** The person confirmed (or the page showed) that this form is the current job's. */
    async link(
      jobId: string,
      url: string,
      tabId: number | null,
    ): Promise<ApiResult<unknown>> {
      const state = await deps.load()
      // Another tab may have moved the queue on since this panel was drawn.
      if (state.current?.jobId !== jobId) return failed('queue_moved')
      const result = await deps.link(jobId, url)
      if (result.ok) await deps.save({ ...state, formUrl: url, tabId })
      return result
    },

    /** Go to the next job, first marking this one applied when the person says so. */
    async next(
      jobId: string,
      applied: boolean,
      tabId: number | null,
    ): Promise<ApiResult<Next>> {
      const state = await deps.load()
      const { current } = state
      if (current?.jobId !== jobId) return failed('queue_moved')
      if (applied) {
        const marked = await deps.applied(state.formUrl ?? current.url)
        if (!marked.ok) return marked
        if (!marked.data.matched) return failed('not_matched')
      }
      const list = await deps.list()
      // The job is already marked, so a failed read must not offer to mark it again.
      if (!list.ok && !applied) return list
      const skipped = [...state.skipped, current.jobId]
      const job = (list.ok ? list.data : []).find(
        (j) => !j.fixFirst && isWeb(j.url) && !skipped.includes(j.jobId),
      )
      if (!job) {
        await deps.save(EMPTY)
        return { ok: true, data: { job: null } }
      }
      return begin(job, skipped, tabId)
    },

    async stop(): Promise<void> {
      await deps.save(EMPTY)
    },
  }
}

const words = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const COMPANY_ENDINGS =
  / (inc|llc|ltd|limited|gmbh|plc|corp|corporation|co|company|bv|ab|sa|ag)$/

/**
 * Whether the page is plainly this job: both the company and the whole title are on it.
 * Anything less is not a "no", only a reason to ask the person.
 */
export function looksLike(
  job: Pick<QueueJob, 'title' | 'company'>,
  page: string,
): boolean {
  const text = ` ${words(page)} `
  const company = words(job.company).replace(COMPANY_ENDINGS, '')
  const title = words(job.title)
  return (
    company !== '' &&
    title !== '' &&
    text.includes(` ${company} `) &&
    text.includes(` ${title} `)
  )
}

/** The parts of a form page that name the job: its title, headings and address. */
export function pageNames(doc: Document, href: string): string {
  let address = ''
  try {
    const url = new URL(href)
    address = decodeURIComponent(
      `${url.pathname} ${url.searchParams.get('for') ?? ''}`,
    )
  } catch {
    // an address that cannot be read names nothing
  }
  const site = doc.querySelector('meta[property="og:site_name"]')
  return [
    doc.title,
    site?.getAttribute('content') ?? '',
    ...Array.from(doc.querySelectorAll('h1, h2')).map(
      (heading) => heading.textContent ?? '',
    ),
    address,
  ].join(' | ')
}
