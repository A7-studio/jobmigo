import { describe, expect, it } from 'vitest'
import type { PreparationItem } from '#/lib/prepare-api'
import {
  finishedSince,
  loaderSteps,
  prepareCopy,
  verdictAdvice,
} from '#/lib/prepare-view'

const item = (over: Partial<PreparationItem> = {}): PreparationItem => ({
  jobId: 'j1',
  trackId: 't',
  status: 'ready',
  step: 'done',
  band: 'strong',
  code: null,
  title: 'Flutter Engineer',
  company: 'Acme',
  toFix: 0,
  updatedAt: '2026-11-13T10:00:00Z',
  ...over,
})

describe('prepare view', () => {
  it('marks the steps done, active and next as the work moves on', () => {
    const states = (s: 'fit' | 'kit' | 'done') =>
      loaderSteps(s).map((x) => x.state)
    expect(states('fit')).toEqual(['done', 'active', 'todo', 'todo'])
    expect(states('kit')).toEqual(['done', 'done', 'active', 'todo'])
    expect(states('done')).toEqual(['done', 'done', 'done', 'done'])
  })

  it('tells a stretch from a weak fit in plain words', () => {
    expect(verdictAdvice('stretch').title).toMatch(/stretch/)
    expect(verdictAdvice('poor').title).toMatch(/weak fit/)
  })

  it('never shows a code, and says what to do for each failure', () => {
    expect(prepareCopy('no_track').action).toBe('profile')
    expect(prepareCopy('interrupted').action).toBe('retry')
    expect(prepareCopy('whatever_new').action).toBe('retry')
    for (const c of ['no_track', 'wrong_type', 'needs_fixing', null, 'x']) {
      const copy = prepareCopy(c)
      expect(copy.title + copy.body).not.toMatch(/_|undefined/)
    }
  })

  it('notifies only for jobs that were running and have now finished', () => {
    const before = new Map([
      ['j1', 'running'],
      ['j2', 'running'],
      ['j3', 'running'],
      ['j4', 'ready'],
    ])
    const notes = finishedSince(before, [
      item({ jobId: 'j1', status: 'ready' }),
      item({ jobId: 'j2', status: 'needs_decision', band: 'stretch' }),
      item({ jobId: 'j3', status: 'failed', code: 'unexpected' }),
      item({ jobId: 'j4', status: 'ready' }), // was not running: no note
      item({ jobId: 'j5', status: 'ready' }), // not seen before: no note
      item({ jobId: 'j3', status: 'running' }), // still running: no note
    ])
    expect(notes.map((n) => [n.jobId, n.tone])).toEqual([
      ['j1', 'good'],
      ['j2', 'ask'],
      ['j3', 'bad'],
    ])
    expect(notes[1]?.text).toMatch(/stretch/)
    expect(
      finishedSince(new Map([['j1', 'running']]), [
        item({ status: 'needs_decision', band: 'poor' }),
      ])[0]?.text,
    ).toMatch(/weak fit/)
    expect(notes[0]?.text).toBe(
      'Your application for Flutter Engineer at Acme is ready to review.',
    )
  })
})
