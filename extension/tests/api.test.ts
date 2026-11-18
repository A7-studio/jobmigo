import { describe, expect, it, vi } from 'vitest'
import { createApi, problemText } from '../src/api'

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })

describe('the API client', () => {
  it('sends the token only to the Jobmigo address, as a bearer header', async () => {
    const fetchFn = vi.fn(async () =>
      reply({ plan: 'free', used: 0, limit: 3, left: 3 }),
    )
    const api = createApi(
      'https://usejobmigo.com',
      async () => 'jmx_abc',
      fetchFn,
    )
    await api.usage()
    const [url, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ]
    expect(url).toBe('https://usejobmigo.com/api/extension/usage')
    expect((init.headers as Record<string, string>).authorization).toBe(
      'Bearer jmx_abc',
    )
  })

  it('does not call the server without a token', async () => {
    const fetchFn = vi.fn()
    const api = createApi('https://x.test', async () => null, fetchFn)
    expect(await api.profile()).toEqual({
      ok: false,
      code: 'not_connected',
      status: 401,
    })
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('exchanges a code without any token', async () => {
    const fetchFn = vi.fn(async () => reply({ token: 'jmx_new' }, 201))
    const api = createApi('https://x.test', async () => 'jmx_old', fetchFn)
    expect(await api.exchange('ABCD2345', 'Chrome')).toEqual({
      ok: true,
      data: { token: 'jmx_new' },
    })
    const init = (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(
      (init.headers as Record<string, string>).authorization,
    ).toBeUndefined()
    expect(JSON.parse(init.body as string)).toEqual({
      code: 'ABCD2345',
      label: 'Chrome',
    })
  })

  it('turns failures into results with a safe code', async () => {
    const limited = createApi(
      'https://x.test',
      async () => 't',
      async () => reply({ code: 'quota_reached', message: 'x' }, 429),
    )
    expect(await limited.countFill('boards.greenhouse.io')).toEqual({
      ok: false,
      code: 'quota_reached',
      status: 429,
    })
    const odd = createApi(
      'https://x.test',
      async () => 't',
      async () => reply({ code: '<script>' }, 500),
    )
    expect(await odd.usage()).toMatchObject({ ok: false, code: 'unexpected' })
    const down = createApi(
      'https://x.test',
      async () => 't',
      async () => {
        throw new Error('offline')
      },
    )
    expect(await down.usage()).toMatchObject({ ok: false, code: 'network' })
  })

  it('has a plain message for each failure the person can meet', () => {
    for (const code of [
      'not_connected',
      'quota_reached',
      'network',
      'validation_failed',
      'too_many_requests',
      'other',
    ]) {
      expect(problemText(code).length).toBeGreaterThan(10)
    }
  })
})
