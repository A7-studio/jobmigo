import { describe, expect, it, vi } from 'vitest'

import type { WhatsappState } from '#/lib/whatsapp-api'
import {
  alertsLeft,
  getWhatsapp,
  sendWhatsappCode,
  whatsappProblem,
} from '#/lib/whatsapp-api'
import { handleWhatsappNumber } from '#/server/whatsapp/http'

const getSession = vi.fn()
vi.mock('#/lib/auth', () => ({ auth: { api: { getSession } } }))

const state = (over: Partial<WhatsappState> = {}): WhatsappState => ({
  status: 'verified',
  phoneHint: '+254••••••678',
  included: true,
  available: true,
  alerts: { plan: 'week', used: 4, limit: 10, left: 6 },
  ...over,
})

describe('whatsapp client', () => {
  it('says how many alerts are left', () => {
    expect(alertsLeft(state())).toBe('6 of 10 alerts left this period')
  })

  it('turns every engine code into plain words, never the raw code', () => {
    for (const code of [
      'plan_required',
      'phone_in_use',
      'wrong_code',
      'code_expired',
      'whatsapp_not_configured',
    ]) {
      expect(whatsappProblem(code)).not.toContain('_')
    }
    expect(whatsappProblem('something_new')).toBe(
      'Something went wrong. Try again.',
    )
  })

  it('sends the number as JSON and returns the state', async () => {
    let sent: { url: string; body: string } | undefined
    const fetchFn = async (url: string, init: RequestInit) => {
      sent = { url, body: String(init.body) }
      return new Response(JSON.stringify(state({ status: 'pending' })), {
        status: 200,
      })
    }
    const result = await sendWhatsappCode('+254712345678', {
      fetchFn: fetchFn as unknown as typeof fetch,
    })
    expect(sent).toEqual({
      url: '/api/whatsapp/number',
      body: '{"phone":"+254712345678"}',
    })
    expect(result).toMatchObject({ ok: true, data: { status: 'pending' } })
  })

  it('reports an engine refusal by its code and a network failure as one', async () => {
    const refused = async () =>
      new Response(JSON.stringify({ code: 'plan_required' }), { status: 402 })
    expect(
      await getWhatsapp({ fetchFn: refused as unknown as typeof fetch }),
    ).toMatchObject({ ok: false, code: 'plan_required' })
    const gone = async () => {
      throw new Error('offline')
    }
    expect(
      await getWhatsapp({ fetchFn: gone as unknown as typeof fetch }),
    ).toMatchObject({ ok: false, code: 'network' })
  })
})

const USER = '3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44'
const env = {
  ENGINE_URL: 'http://engine.test:8000',
  ENGINE_TOKEN: 'a-very-secret-engine-token-of-sufficient-length',
}

describe('whatsapp server handlers', () => {
  it('pass the body to the engine for the signed-in person only', async () => {
    const calls: { url: string; body: unknown }[] = []
    const fetchFn = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) })
      return new Response(JSON.stringify(state({ status: 'pending' })), {
        status: 200,
      })
    })
    const request = new Request('http://x.test/api/whatsapp/number', {
      method: 'POST',
      body: '{"phone":"+254712345678"}',
    })
    const response = await handleWhatsappNumber(request, {
      requireUser: async () => ({ id: USER }),
      fetchFn,
      env,
    })
    expect(response.status).toBe(200)
    expect(calls[0]?.url).toBe(
      'http://engine.test:8000/internal/whatsapp/number',
    )
    expect(calls[0]?.body).toEqual({ phone: '+254712345678' })
  })

  it('refuse someone who is not signed in, without calling the engine', async () => {
    getSession.mockResolvedValue(null)
    const fetchFn = vi.fn()
    const response = await handleWhatsappNumber(
      new Request('http://x.test', { method: 'POST', body: '{}' }),
      { fetchFn, env },
    )
    expect(response.status).toBe(401)
    expect(fetchFn).not.toHaveBeenCalled()
  })
})
