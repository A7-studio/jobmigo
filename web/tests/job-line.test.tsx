import { renderToStaticMarkup } from 'react-dom/server'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'
import { JobLineRow } from '#/components/jobs/job-line'
import type { Job } from '#/lib/jobs-api'
import type { JobLine } from '#/lib/my-jobs'

const line = {
  job: { id: 'j1', title: 'Accountant', company: 'Acme', location: 'Kenya' },
  note: 'CV is ready',
  asks: 'start',
} as unknown as Omit<JobLine, 'job'> & { job: Job }

async function draw(onRemove: (() => void) | null) {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <ul>
          <JobLineRow
            line={line}
            shown={false}
            yours
            busy={false}
            onRemove={onRemove}
          />
        </ul>
      ),
    }),
    history: createMemoryHistory(),
  })
  await router.load()
  return renderToStaticMarkup(<RouterProvider router={router} />)
}

describe('a job in My jobs', () => {
  it('has a remove button named after the job, outside its link', async () => {
    const html = await draw(() => {})
    expect(html).toContain('aria-label="Remove Accountant, Acme"')
    expect(html).toMatch(/<\/a><button[^>]*aria-label="Remove/)
  })

  it('has none once the job is removed', async () => {
    expect(await draw(null)).not.toContain('<button')
  })
})
