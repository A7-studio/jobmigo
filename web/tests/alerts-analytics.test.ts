import { describe, expect, it, vi } from 'vitest'
import { scrub } from '#/server/alerts'
import { eventBody, track } from '#/server/analytics'

describe('error alerts', () => {
  it('keep the error type and drop messages, request data and the person', () => {
    const out = scrub({
      exception: { values: [{ type: 'TypeError', value: 'ada@example.com' }] },
      request: {
        method: 'POST',
        url: 'https://usejobmigo.com/api/cv?x=1',
        data: 'cv text',
        headers: { cookie: 'c' },
      },
      user: { email: 'ada@example.com' },
      breadcrumbs: [{ message: 'm' }],
    })
    expect(out.exception).toEqual({
      values: [{ type: 'TypeError', value: '' }],
    })
    expect(out.request).toEqual({
      method: 'POST',
      url: 'https://usejobmigo.com/api/cv',
    })
    expect(out).not.toHaveProperty('user')
    expect(out).not.toHaveProperty('breadcrumbs')
  })
})

describe('product events', () => {
  it('carry the account id and plain properties, no person profile', () => {
    const body = eventBody(
      'k',
      'user-1',
      'pass_bought',
      { plan: 'week' },
      new Date(0),
    )
    expect(body).toEqual({
      api_key: 'k',
      event: 'pass_bought',
      distinct_id: 'user-1',
      timestamp: '1970-01-01T00:00:00.000Z',
      properties: {
        plan: 'week',
        $process_person_profile: false,
        $lib: 'jobmigo-server',
      },
    })
  })

  it('send nothing without a key, and post to the host with one', () => {
    const fetchFn = vi.fn(() => Promise.resolve(new Response(null)))
    track('u', 'signed_up', {}, {}, fetchFn)
    expect(fetchFn).not.toHaveBeenCalled()
    track(
      'u',
      'signed_up',
      {},
      { POSTHOG_KEY: 'k', POSTHOG_HOST: 'https://ph.test/' },
      fetchFn,
    )
    expect(fetchFn).toHaveBeenCalledWith(
      'https://ph.test/i/v0/e/',
      expect.anything(),
    )
  })
})
