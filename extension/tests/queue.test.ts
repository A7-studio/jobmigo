import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Reply, Send, Start } from '../src/messages'
import { mountPanel } from '../src/panel'
import { knownJob, mountSubmitted } from '../src/queue-panel'
import type { PanelQueue } from '../src/queue-panel'
import { EMPTY, createQueue, looksLike, pageNames } from '../src/queue'
import type { QueueDeps, QueueJob, QueueState } from '../src/queue'
import { ASHBY, GREENHOUSE, LEVER } from '../src/site'
import { makeManifest } from '../manifest.mjs'

const job = (n: number, over: Partial<QueueJob> = {}): QueueJob => ({
  jobId: `id-${n}`,
  title: `Engineer ${n}`,
  company: 'Acme',
  url: `https://jobicy.com/jobs/${n}`,
  fixFirst: false,
  ...over,
})
const FORM = 'https://jobs.lever.co/acme/1'

function setup(jobs: QueueJob[], over: Partial<QueueDeps> = {}) {
  let state: QueueState = EMPTY
  const opened: [string, number | null][] = []
  const applied = vi.fn(async (_url: string) => ({
    ok: true as const,
    data: { matched: true },
  }))
  const queue = createQueue({
    load: async () => state,
    save: async (next) => {
      state = next
    },
    list: async () => ({ ok: true, data: jobs }),
    link: async () => ({ ok: true, data: { linked: true } }),
    applied,
    open: async (url, tab) => {
      opened.push([url, tab])
    },
    ...over,
  })
  return { queue, opened, applied, state: () => state }
}

describe('the queue', () => {
  it('opens the chosen job in a new tab, then the next in the same tab', async () => {
    const { queue, opened, applied, state } = setup([job(1), job(2)])
    await queue.start('id-1')
    await queue.link('id-1', FORM, 7)
    expect(await queue.next('id-1', true, 7)).toMatchObject({
      ok: true,
      data: { job: { jobId: 'id-2' } },
    })
    expect(applied).toHaveBeenCalledExactlyOnceWith(FORM)
    expect(opened).toEqual([
      ['https://jobicy.com/jobs/1', null],
      ['https://jobicy.com/jobs/2', 7],
    ])
    // The last job's form is not carried over to the next job.
    expect(state()).toMatchObject({ formUrl: null, tabId: null })
  })

  it('marks by the posting when the form was never linked', async () => {
    const { queue, applied } = setup([job(1)])
    await queue.start('id-1')
    await queue.next('id-1', true, null)
    expect(applied).toHaveBeenCalledWith('https://jobicy.com/jobs/1')
  })

  it('skips without marking, does not come back to it, and ends when none are left', async () => {
    const { queue, applied, state } = setup([
      job(1),
      job(2),
      job(3, { fixFirst: true }),
      job(4, { url: 'javascript:alert(1)' }),
    ])
    await queue.start('id-1')
    await queue.next('id-1', false, 1)
    expect(await queue.next('id-2', false, 1)).toEqual({
      ok: true,
      data: { job: null },
    })
    expect(applied).not.toHaveBeenCalled()
    expect(state()).toEqual(EMPTY)
  })

  it('stays on the job when marking it applied fails or finds nothing', async () => {
    for (const [answer, code] of [
      [{ ok: false, code: 'network', status: 0 }, 'network'],
      [{ ok: true, data: { matched: false } }, 'not_matched'],
    ] as const) {
      const { queue, opened, state } = setup([job(1), job(2)], {
        applied: async () => answer,
      })
      await queue.start('id-1')
      expect(await queue.next('id-1', true, 1)).toMatchObject({ code })
      expect(opened).toHaveLength(1)
      expect(state().current?.jobId).toBe('id-1')
    }
  })

  it('refuses an old panel after the queue has moved on', async () => {
    const { queue, applied, state } = setup([job(1), job(2)])
    await queue.start('id-2')
    expect(await queue.next('id-1', true, 1)).toMatchObject({
      code: 'queue_moved',
    })
    expect(await queue.link('id-1', FORM, 1)).toMatchObject({
      code: 'queue_moved',
    })
    expect(applied).not.toHaveBeenCalled()
    expect(state().formUrl).toBeNull()
  })

  it('does not start for an account without access, an unknown job or a CV to fix', async () => {
    const closed = setup([], {
      list: async () => ({ ok: false, code: 'not_found', status: 404 }),
    })
    expect(await closed.queue.start('id-1')).toMatchObject({ ok: false })
    const { queue, opened } = setup([job(1, { fixFirst: true })])
    expect(await queue.start('id-1')).toMatchObject({ ok: false })
    expect(await queue.start('id-9')).toMatchObject({ ok: false })
    expect([...closed.opened, ...opened]).toEqual([])
  })
})

describe('telling whether a page is the job', () => {
  const wanted = { title: 'Backend Engineer', company: 'Acme, Inc.' }
  it.each([
    ['Backend Engineer at ACME | Careers', true],
    ['Job Application for Backend Engineer at Globex', false],
    ['Frontend Engineer at Acme', false],
    ['Backend Engineer at Acmeville', false],
    ['', false],
  ])('%s', (page, expected) => {
    expect(looksLike(wanted, page)).toBe(expected)
  })
  it('never matches on an empty name', () => {
    expect(looksLike({ title: 'Engineer', company: '!!' }, 'Engineer')).toBe(
      false,
    )
  })
  it('reads the title, headings and address, and survives a bad address', () => {
    document.title = 'Apply'
    document.body.innerHTML = '<h1>Backend Engineer</h1><p>Acme</p>'
    const at = (href: string) => looksLike(wanted, pageNames(document, href))
    expect(at('https://jobs.lever.co/acme/1/apply')).toBe(true)
    expect(at('https://jobs.lever.co/%E0%A4%A/1')).toBe(false)
  })
})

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
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0))
}
const START: Start = {
  account: { name: 'Sam', email: 's@x.co' },
  details: {},
  usage: { plan: 'pro', used: 1, limit: 100, left: 99 },
}

function panel(over: Partial<PanelQueue> = {}) {
  const sent: unknown[] = []
  const fill = vi.fn(async () => ({ filled: [], skipped: [] }))
  const queue: PanelQueue = {
    job: job(1),
    certain: false,
    link: vi.fn(async () => ({ ok: true as const, data: null })),
    next: vi.fn(async () => ({ ok: true as const, data: { job: null } })),
    ...over,
  }
  mountPanel(document, {
    send: (async (request) => {
      sent.push(request)
      return { ok: true, data: START } as Reply<Start>
    }) as Send,
    host: 'jobs.lever.co',
    url: FORM,
    fill,
    resume: async () => ({ status: 'no_cv' }),
    known: knownJob(queue),
  })
  return { sent, fill, queue }
}

describe('the panel for a queue job', () => {
  it('asks first when the page does not name the job, and fills only on yes', async () => {
    const { fill, queue, sent } = panel()
    await settle()
    expect(shadow.textContent).toContain('Is this form for this job?')
    expect(shadow.textContent).toContain('Engineer 1 at Acme')
    expect(fill).not.toHaveBeenCalled()
    expect(queue.link).not.toHaveBeenCalled()
    click('Yes, fill it')
    await settle()
    expect(queue.link).toHaveBeenCalledOnce()
    expect(sent[0]).toEqual({
      type: 'start',
      host: 'jobs.lever.co',
      jobId: 'id-1',
    })
    expect(fill).toHaveBeenCalledOnce()
  })

  it('treats the form as any other after no', async () => {
    const { queue, sent } = panel()
    click('No, another job')
    click('Fill this form')
    await settle()
    expect(queue.link).not.toHaveBeenCalled()
    expect(sent[0]).toEqual({ type: 'start', host: 'jobs.lever.co' })
    expect(shadow.textContent).toContain('I submitted it: mark as applied')
  })

  it('fills at once when the page plainly names the job', async () => {
    const { fill, queue } = panel({ certain: true })
    await settle()
    expect(fill).toHaveBeenCalledOnce()
    expect(shadow.textContent).toContain('Applying to Engineer 1 at Acme')
    expect(queue.next).not.toHaveBeenCalled()
    click('I submitted it, next job')
    await settle()
    expect(queue.next).toHaveBeenCalledExactlyOnceWith(true)
    expect(shadow.textContent).toContain('That was the last one')
  })

  it('does not fill when the form could not be linked', async () => {
    const { fill } = panel({
      certain: true,
      link: async () => ({ ok: false, code: 'queue_moved' }),
    })
    await settle()
    expect(fill).not.toHaveBeenCalled()
    expect(shadow.textContent).toContain('moved on to another job')
  })

  it('asks on the thank-you page, and lets a failed mark be tried again', async () => {
    const next = vi.fn(async () => ({ ok: false as const, code: 'network' }))
    mountSubmitted(document, { job: job(1), next })
    expect(next).not.toHaveBeenCalled()
    click('I submitted it, next job')
    await settle()
    expect(shadow.textContent).toContain('Could not reach Jobmigo')
    click('I submitted it, next job')
    await settle()
    expect(next).toHaveBeenCalledTimes(2)
  })
})

describe('submitting is always the person’s', () => {
  it.each([
    [GREENHOUSE, 'greenhouse-job-boards.html'],
    [LEVER, 'lever-apply.html'],
    [ASHBY, 'ashby-application.html'],
  ])('filling $name never submits', async (site, fixture) => {
    const html = readFileSync(join('tests/fixtures', fixture), 'utf8')
    const page = new DOMParser().parseFromString(html, 'text/html')
    document.body.innerHTML = page.body.innerHTML
    const pressed: string[] = []
    document.addEventListener('submit', () => pressed.push('submit'), true)
    document.addEventListener(
      'click',
      (event) => {
        const button = (event.target as Element).closest('button, input')
        const text = `${button?.textContent} ${button?.getAttribute('value')}`
        if (
          button?.getAttribute('type') === 'submit' ||
          /submit|send application/i.test(text)
        ) {
          pressed.push(text)
        }
      },
      true,
    )
    expect(site.findForm(document)).not.toBeNull()
    const report = await site.fillForm(document, {
      account: { name: 'Sam Gichu', email: 's@x.co' },
      details: {
        phone: '+254700000000',
        city: 'Nairobi',
        country: 'Kenya',
        needsSponsorship: 'no',
        willingToRelocate: 'no',
      },
    })
    expect(report.filled.length).toBeGreaterThan(0)
    expect(pressed).toEqual([])
  })

  it('has no code that submits a form', () => {
    const files = readdirSync('src', { recursive: true }) as string[]
    for (const file of files.filter((f) => f.endsWith('.ts'))) {
      expect(readFileSync(join('src', file), 'utf8')).not.toMatch(
        /\.submit\(|requestSubmit/,
      )
    }
  })
})

describe('the private build', () => {
  const base = 'https://usejobmigo.com'
  it('adds only our own site and Lever’s thank-you page, and no permission', () => {
    const open = makeManifest(base)
    const closed = makeManifest(base, true)
    expect(closed.permissions).toEqual(open.permissions)
    expect(closed.host_permissions).toEqual(open.host_permissions)
    expect(closed.content_scripts).toHaveLength(2)
    expect(closed.content_scripts[1]?.matches).toEqual([`${base}/*`])
    expect(JSON.stringify(open)).not.toMatch(/bridge|thanks|private/)
  })
})
