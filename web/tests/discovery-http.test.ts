import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  RUN_TIMEOUT_MS,
  handleBrowse,
  handleDiscovery,
  handleDiscoveryRun,
  handleDiscoverySettings,
  handleMatchDecide,
  handleMatches,
} from '#/server/discovery/http'

const getSession = vi.fn()
vi.mock('#/lib/auth', () => ({ auth: { api: { getSession } } }))

const USER = '3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44'
const ID = '9a1c2d3e-4b5f-4a6b-8c7d-0e1f2a3b4c5d'
const TOKEN = 'a-very-secret-engine-token-of-sufficient-length'
const env = { ENGINE_URL: 'http://engine.test:8000', ENGINE_TOKEN: TOKEN }
const signedIn = async () => ({ id: USER })
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })
const request = (method: string, body?: unknown, url = 'http://app.test/x') =>
  new Request(url, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  })

afterEach(() => {
  vi.restoreAllMocks()
  getSession.mockReset()
})

describe('discovery handlers', () => {
  it('answer 401 without a session and never call the engine', async () => {
    getSession.mockResolvedValue(null)
    const fetchFn = vi.fn()
    const deps = { fetchFn, env }
    const results = await Promise.all([
      handleDiscovery(request('GET'), deps),
      handleDiscoverySettings(request('PUT', {}), deps),
      handleDiscoveryRun(request('POST'), deps),
      handleMatches(request('GET'), deps),
      handleMatchDecide(request('PATCH', { state: 'kept' }), ID, deps),
    ])
    expect(results.map((r) => r.status)).toEqual([401, 401, 401, 401, 401])
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('forward to the engine paths with the person as the caller', async () => {
    const fetchFn = vi.fn(async (..._args: unknown[]) => reply({ ok: 1 }))
    const deps = { fetchFn, env, requireUser: signedIn }
    await handleDiscovery(request('GET'), deps)
    await handleDiscoverySettings(request('PUT', { enabled: true }), deps)
    await handleDiscoveryRun(request('POST'), deps)
    await handleMatchDecide(request('PATCH', { state: 'kept' }), ID, deps)
    const urls = fetchFn.mock.calls.map((c) => String(c[0]))
    expect(urls).toEqual([
      'http://engine.test:8000/internal/discovery',
      'http://engine.test:8000/internal/discovery/settings',
      'http://engine.test:8000/internal/discovery/run',
      `http://engine.test:8000/internal/discovery/matches/${ID}`,
    ])
    expect(RUN_TIMEOUT_MS).toBeGreaterThan(30_000)
  })

  it('pass only a known state to the engine', async () => {
    const fetchFn = vi.fn(async (..._args: unknown[]) => reply([]))
    const deps = { fetchFn, env, requireUser: signedIn }
    await handleMatches(
      request('GET', undefined, 'http://app.test/x?state=filtered'),
      deps,
    )
    await handleMatches(
      request('GET', undefined, 'http://app.test/x?state=../admin'),
      deps,
    )
    const urls = fetchFn.mock.calls.map((c) => String(c[0]))
    expect(urls).toEqual([
      'http://engine.test:8000/internal/discovery/matches?state=filtered',
      'http://engine.test:8000/internal/discovery/matches',
    ])
  })

  it('refuse a match id that is not an id', async () => {
    const fetchFn = vi.fn()
    const deps = { fetchFn, env, requireUser: signedIn }
    const r = await handleMatchDecide(
      request('PATCH', { state: 'kept' }),
      '../x',
      deps,
    )
    expect(r.status).toBeGreaterThanOrEqual(400)
    expect(fetchFn).not.toHaveBeenCalled()
  })
})

describe('browse handler', () => {
  it('passes only the known filters on to the engine', async () => {
    const fetchFn = vi.fn(async (_url: string) =>
      reply({ items: [], total: 0, page: 1, pages: 1 }),
    )
    const response = await handleBrowse(
      request(
        'GET',
        undefined,
        'http://app.test/api/discovery/browse?reach=0&evil=1&q=nairobi&others=true',
      ),
      { fetchFn, env, requireUser: signedIn },
    )
    expect(response.status).toBe(200)
    const url = String(fetchFn.mock.calls[0]?.[0])
    expect(url).toContain(
      '/internal/discovery/browse?q=nairobi&reach=0&others=true',
    )
    expect(url).not.toContain('evil')
  })

  it('answers 401 without a session', async () => {
    getSession.mockResolvedValue(null)
    const fetchFn = vi.fn()
    const response = await handleBrowse(request('GET'), { fetchFn, env })
    expect(response.status).toBe(401)
    expect(fetchFn).not.toHaveBeenCalled()
  })
})
