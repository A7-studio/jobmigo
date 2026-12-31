import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FAQ } from '#/components/Faq'
import { POINTS } from '#/components/PassPrices'
import { CvDemo } from '#/components/home/CvDemo'
import { ASKED_FIRST } from '#/components/home/Questions'
import { FACTS, SAMPLE_JOBS } from '#/components/home/samples'
import { kindsOf, mixed, orNull } from '#/lib/home-jobs'
import type { OpenJobCard } from '#/lib/open-jobs'
import { CVS_IN, PRODUCTS, eachCv, productById } from '#/lib/pricing'

const job = (key: string, company: string): OpenJobCard => ({
  key,
  slug: key,
  title: 'Accountant',
  company,
  location: null,
  remote: true,
  salary: null,
  postedAt: null,
  summary: '',
})

describe('the CV that changes', () => {
  it('uses the same facts for every job, and adds none', () => {
    const all = Object.keys(FACTS).sort()
    for (const sample of SAMPLE_JOBS) {
      expect([...sample.order].sort()).toEqual(all)
      // What the job asked for is what it reads first.
      expect([...sample.order].slice(0, sample.asked.length)).toEqual(
        sample.asked,
      )
    }
  })

  it('is whole in the server HTML, and says it is made up', () => {
    const html = renderToStaticMarkup(<CvDemo />)
    expect(html).toContain('payroll for 48 staff')
    expect(html).toContain('made-up example')
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
  })
})

describe('jobs on the homepage', () => {
  it('shows one job from each company before a second from any', () => {
    const jobs = [job('1', 'A'), job('2', 'a '), job('3', 'B'), job('4', 'C')]
    expect(mixed(jobs, 3).map((j) => j.key)).toEqual(['1', '3', '4'])
    expect(mixed(jobs).map((j) => j.key)).toEqual(['1', '3', '4', '2'])
  })

  it('offers only kinds of work with open jobs', () => {
    const group = (slug: string, count: number) => ({
      slug,
      count,
      title: '',
      blurb: '',
    })
    expect(
      kindsOf([
        group('remote-sales-jobs', 4),
        group('jobs-in-kenya', 2),
        group('remote-design-jobs', 0),
      ]).map((k) => k.label),
    ).toEqual(['In Kenya', 'Sales'])
  })
})

describe('the page without its jobs', () => {
  afterEach(() => vi.useRealTimers())
  it('goes on when the jobs fail or take too long', async () => {
    expect(await orNull(Promise.resolve(1), 50)).toBe(1)
    expect(await orNull(Promise.reject(new Error('down')), 50)).toBeNull()
    vi.useFakeTimers()
    const slow = orNull(new Promise(() => {}), 2000)
    await vi.advanceTimersByTimeAsync(2000)
    expect(await slow).toBeNull()
  })
})

describe('prices on the homepage', () => {
  it('counts the CVs each pass says it gives', () => {
    for (const p of PRODUCTS) {
      if (p.id === 'pro90') continue
      expect(POINTS[p.id].points.join(' ')).toMatch(
        new RegExp(`\\b${CVS_IN[p.id]} CVs`),
      )
    }
    expect(eachCv(productById('plus')!)).toBe('About KES 58 for each CV')
    expect(eachCv(productById('pro30')!)).toBe('About $0.40 for each CV')
  })

  it('answers each question it promises to', () => {
    for (const q of ASKED_FIRST) expect(FAQ.some((f) => f.q === q)).toBe(true)
  })
})
