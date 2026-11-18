import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Reply, Send, Start } from '../src/messages'
import { mountPanel } from '../src/panel'
import type { FillReport, ResumeOutcome } from '../src/types'
import { makeManifest } from '../manifest.mjs'

const manifest = makeManifest('https://usejobmigo.com')

const START: Start = {
  account: { name: 'Sam Gichu', email: 's@x.co' },
  details: { city: 'Nairobi' },
  usage: { plan: 'free', used: 1, limit: 3, left: 2 },
}
const REPORT: FillReport = {
  filled: [{ label: 'Email', source: 'Your email' }],
  skipped: [
    { label: 'Gender', reason: 'sensitive' },
    { label: 'Evil <img src=x onerror=alert(1)>', reason: 'unknown' },
  ],
}

function setup(
  send: Send,
  fill = vi.fn(async () => REPORT),
  resume: () => Promise<ResumeOutcome> = async () => ({ status: 'not_saved' }),
) {
  const host = mountPanel(document, {
    send,
    host: 'boards.greenhouse.io',
    fill,
    resume,
  })
  // The shadow root is closed on purpose; tests reach it through a spy on attachShadow.
  return { host, fill }
}

let shadow: ShadowRoot
beforeEach(() => {
  document.body.innerHTML = ''
  const original = Element.prototype.attachShadow
  Element.prototype.attachShadow = function (init) {
    shadow = original.call(this, { ...init, mode: 'open' })
    return shadow
  }
})

const click = (label: string) =>
  Array.from(shadow.querySelectorAll('button'))
    .find((b) => b.textContent === label)
    ?.click()
const tick = () => new Promise((r) => setTimeout(r, 0))

describe('the panel', () => {
  it('offers one action, and says the person submits', () => {
    setup(vi.fn() as unknown as Send)
    expect(shadow.textContent).toContain('Fill this form')
    expect(shadow.textContent).toContain('press submit yourself')
  })

  it('counts first, then fills, then lists what was left', async () => {
    const order: string[] = []
    const send = (async (request) => {
      order.push(request.type)
      return { ok: true, data: START } as Reply<Start>
    }) as Send
    const fill = vi.fn(async () => {
      order.push('fill')
      return REPORT
    })
    setup(send, fill)
    click('Fill this form')
    await tick()
    await tick()
    expect(order).toEqual(['start', 'fill'])
    expect(shadow.textContent).toContain('Resume: attach your own')
    expect(fill).toHaveBeenCalledWith({
      account: START.account,
      details: START.details,
    })
    expect(shadow.textContent).toContain('Filled 1 fields')
    expect(shadow.textContent).toContain('Gender: Left for you')
    expect(shadow.textContent).toContain('2 autofills left')
  })

  it('shows page text as text, never as markup', async () => {
    setup((async () => ({ ok: true, data: START })) as Send)
    click('Fill this form')
    await tick()
    await tick()
    expect(shadow.querySelector('img')).toBeNull()
    expect(shadow.textContent).toContain('<img src=x')
  })

  it('does not fill when refused at the limit', async () => {
    const fill = vi.fn(async () => REPORT)
    setup((async () => ({ ok: false, code: 'quota_reached' })) as Send, fill)
    click('Fill this form')
    await tick()
    expect(fill).not.toHaveBeenCalled()
    expect(shadow.textContent).toContain('used this period')
    expect(shadow.textContent).toContain('Fill this form')
  })

  it('closes itself', () => {
    const { host } = setup(vi.fn() as unknown as Send)
    click('Close')
    expect(document.body.contains(host)).toBe(false)
  })
})

describe('the manifest', () => {
  it('asks only for storage and the Jobmigo site, and runs only on Greenhouse', () => {
    expect(manifest.permissions).toEqual(['storage'])
    expect(manifest.host_permissions).toHaveLength(1)
    const matches = manifest.content_scripts[0]?.matches ?? []
    expect(matches.length).toBe(3)
    expect(matches.every((m: string) => m.includes('greenhouse.io'))).toBe(true)
    expect(JSON.stringify(manifest)).not.toContain('<all_urls>')
  })
})

describe('the resume line', () => {
  it('says which file was attached and to check it', async () => {
    setup(
      (async () => ({ ok: true, data: START })) as Send,
      undefined,
      async () => ({
        status: 'attached',
        filename: 'Sam - CV - Acme.pdf',
        company: 'Acme',
      }),
    )
    click('Fill this form')
    await tick()
    await tick()
    await tick()
    expect(shadow.textContent).toContain('Resume attached: Sam - CV - Acme.pdf')
  })
})
