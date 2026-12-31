import { describe, expect, it, vi } from 'vitest'
import { exportKit, getJobPost } from '#/lib/jobs-api'
import type { JobPost } from '#/lib/jobs-api'
import { kitCopy } from '#/lib/kit-view'
import { postState } from '#/lib/use-post'

const post = (status: JobPost['status']): JobPost => ({ status, url: null })

describe('no CV for a job post that is gone', () => {
  it('waits for the check, and believes a post that is gone over anyone', () => {
    expect(postState(undefined, true, null)).toBe('checking')
    expect(postState(post('gone'), false, null)).toBe('gone')
    expect(postState(post('gone'), false, true)).toBe('gone')
  })

  it('lets a CV go for a post that opens, or a job without a link', () => {
    expect(postState(post('open'), false, null)).toBe('ready')
    expect(postState(post('none'), false, null)).toBe('ready')
  })

  it('asks the person when it cannot tell, also when the check failed', () => {
    expect(postState(post('unsure'), false, null)).toBe('ask')
    expect(postState(undefined, false, null)).toBe('ask')
    expect(postState(post('unsure'), false, true)).toBe('ready')
    expect(postState(post('unsure'), false, false)).toBe('gone')
  })

  it('reads the check, and sends the person’s word with the download', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      Response.json({ status: 'gone', url: 'https://x.example/1' }),
    )
    expect(await getJobPost('j', { fetchFn })).toEqual({
      ok: true,
      data: { status: 'gone', url: 'https://x.example/1' },
    })
    expect(fetchFn.mock.calls[0][0]).toBe('/api/jobs/j/post')

    const refuse = vi.fn<typeof fetch>(async () =>
      Response.json({ code: 'post_gone' }, { status: 409 }),
    )
    const wanted = { format: 'pdf', name: 'Amina', postSeen: true } as const
    const result = await exportKit('j', 'k', wanted, { fetchFn: refuse })
    expect(JSON.parse(String(refuse.mock.calls[0][1]?.body))).toEqual(wanted)
    expect(result).toMatchObject({ ok: false, code: 'post_gone' })
    expect(kitCopy('post_gone').title).toBe('This job post is gone')
  })
})
