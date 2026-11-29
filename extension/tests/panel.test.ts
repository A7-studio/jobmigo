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
    url: 'https://boards.greenhouse.io/acme/jobs/1',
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
    expect(shadow.textContent).toContain('shows when it renews')
    expect(shadow.textContent).toContain('Fill this form')
  })

  it('closes itself', () => {
    const { host } = setup(vi.fn() as unknown as Send)
    click('Close')
    expect(document.body.contains(host)).toBe(false)
  })
})

describe('the manifest', () => {
  it('asks only for storage and the Jobmigo site, and runs only on Greenhouse and Lever', () => {
    expect(manifest.permissions).toEqual(['storage'])
    expect(manifest.host_permissions).toHaveLength(1)
    const matches = manifest.content_scripts[0]?.matches ?? []
    expect(matches.length).toBe(6)
    expect(
      matches.every(
        (m: string) =>
          m.includes('greenhouse.io') ||
          m.includes('lever.co') ||
          m.includes('ashbyhq.com'),
      ),
    ).toBe(true)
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

describe('mark as applied', () => {
  async function filled(answer: unknown) {
    const sent: unknown[] = []
    const send = (async (request: { type: string }) => {
      sent.push(request)
      return request.type === 'applied'
        ? { ok: true, data: answer }
        : { ok: true, data: START }
    }) as Send
    setup(send)
    click('Fill this form')
    await tick()
    await tick()
    await tick()
    return sent
  }

  it('does nothing until the person says they submitted', async () => {
    const sent = await filled({ matched: true })
    expect(sent.some((r) => (r as { type: string }).type === 'applied')).toBe(
      false,
    )
    expect(shadow.textContent).toContain('I submitted it: mark as applied')
  })

  it('sends the page address and confirms the move', async () => {
    const sent = await filled({ matched: true, title: 'Dev', company: 'Acme' })
    click('I submitted it: mark as applied')
    await tick()
    expect(sent.at(-1)).toEqual({
      type: 'applied',
      url: 'https://boards.greenhouse.io/acme/jobs/1',
    })
    expect(shadow.textContent).toContain('Dev at Acme is now Applied')
  })

  it('says so when the job is not saved or already further on', async () => {
    await filled({ matched: false })
    click('I submitted it: mark as applied')
    await tick()
    expect(shadow.textContent).toContain('not saved in Jobmigo')
    await filled({ matched: true, already: true, title: 'Dev' })
    click('I submitted it: mark as applied')
    await tick()
    expect(shadow.textContent).toContain('Nothing changed')
  })
})

describe('drafted answers', () => {
  const QUESTION = 'Why do you want to work at Acme?'

  function withQuestion(answer: unknown) {
    const used: string[] = []
    const sent: { type: string; question?: string }[] = []
    const send = (async (request: { type: string; question?: string }) => {
      sent.push(request)
      if (request.type === 'answer') return answer
      return { ok: true, data: START }
    }) as Send
    mountPanel(document, {
      send,
      host: 'boards.greenhouse.io',
      url: 'https://boards.greenhouse.io/acme/jobs/1',
      fill: async () => REPORT,
      resume: async () => ({ status: 'not_saved' }),
      questions: () => [{ label: QUESTION, use: (t) => used.push(t) }],
    })
    return { used, sent }
  }
  async function open() {
    click('Fill this form')
    await tick()
    await tick()
    await tick()
  }

  it('drafts only when asked, shows it as AI with its facts, and uses it only on a click', async () => {
    const { used, sent } = withQuestion({
      ok: true,
      data: {
        matched: true,
        text: 'I like payments.',
        sources: [{ label: 'E1', kind: 'experience' }],
        flags: [],
      },
    })
    await open()
    expect(shadow.textContent).toContain(QUESTION)
    expect(sent.some((r) => r.type === 'answer')).toBe(false)
    click('Draft an answer')
    await tick()
    expect(sent.at(-1)).toMatchObject({ type: 'answer', question: QUESTION })
    expect(shadow.textContent).toContain('AI draft')
    expect(shadow.textContent).toContain('Based on: E1')
    expect(used).toEqual([])
    const box = shadow.querySelector('textarea') as HTMLTextAreaElement
    expect(box.value).toBe('I like payments.')
    box.value = 'I like payments and Kenya.'
    click('Use this answer')
    expect(used).toEqual(['I like payments and Kenya.'])
  })

  it('warns when the fact check flagged the draft', async () => {
    withQuestion({
      ok: true,
      data: {
        matched: true,
        text: 'Grew sales 90%.',
        sources: [],
        flags: ['unsupported_number'],
      },
    })
    await open()
    click('Draft an answer')
    await tick()
    expect(shadow.textContent).toContain('Check this one')
  })

  it('explains a plan limit and a job that is not saved', async () => {
    withQuestion({ ok: false, code: 'quota_reached' })
    await open()
    click('Draft an answer')
    await tick()
    expect(shadow.textContent).toContain('your allowance of drafted answers')
    expect(shadow.textContent).toContain('shows when it renews')
    document.body.innerHTML = ''
    withQuestion({ ok: true, data: { matched: false } })
    await open()
    click('Draft an answer')
    await tick()
    expect(shadow.textContent).toContain('not saved in Jobmigo')
  })
})
