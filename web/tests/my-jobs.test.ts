import { describe, expect, it } from 'vitest'
import type { EvaluatedRequirement, Job } from '#/lib/jobs-api'
import { jobGroups, stepDays, stepOf, tally, wantedList } from '#/lib/my-jobs'
import type { JobLine } from '#/lib/my-jobs'
import { todayCards } from '#/lib/today'
import type { PreparationItem } from '#/lib/prepare-api'

const NOW = new Date('2026-12-30T09:00:00')

const job = (id: string, more: Partial<Job> = {}): Job =>
  ({
    id,
    title: id,
    company: 'Kito',
    status: 'saved',
    stage: 'saved',
    outcome: null,
    appliedAt: null,
    followUpOn: null,
    repliedAt: null,
    stageChangedAt: '2026-12-20T09:00:00',
    ...more,
  }) as Job

const prepared = (jobId: string, more: Partial<PreparationItem>) =>
  ({
    jobId,
    trackId: 't',
    status: 'ready',
    toFix: 0,
    updatedAt: '2026-12-29T09:00:00',
    ...more,
  }) as PreparationItem

const group = (
  jobs: Job[],
  preparations: PreparationItem[] = [],
  more: { opened?: string[]; hidden?: Job[] } = {},
) =>
  jobGroups(
    {
      jobs,
      hidden: more.hidden ?? [],
      cards: todayCards(
        {
          jobs,
          preparations,
          matches: [],
          decided: 0,
          opened: more.opened ?? [],
        },
        NOW,
      ),
      writing: new Set(
        preparations.filter((p) => p.status === 'running').map((p) => p.jobId),
      ),
    },
    NOW,
  )

const say = (lines: JobLine[]) =>
  lines.map((l) => `${l.job.id}: ${l.note} (${l.asks})`)

describe('my jobs', () => {
  it('says what each unfinished job needs, and where pressing it goes', () => {
    const ids = ['sent', 'cv', 'fix', 'unsure', 'broke', 'who', 'new', 'busy']
    const groups = group(
      ids.map((id) => job(id)),
      [
        prepared('cv', {}),
        prepared('fix', { toFix: 2 }),
        prepared('unsure', { status: 'needs_decision' }),
        prepared('broke', { status: 'failed' }),
        prepared('who', { status: 'needs_profile' }),
        prepared('busy', { status: 'running' }),
      ],
      { opened: ['sent'] },
    )
    expect(say(groups.turn)).toEqual([
      'sent: Did you send it? (card)',
      'cv: CV is ready (card)',
      'fix: 2 lines need you (card)',
      'unsure: Still want it? (card)',
      'broke: CV did not finish (card)',
      'who: Check your profile (card)',
      'new: Not started (start)',
    ])
    expect(say(groups.writing)).toEqual(['busy: Writing (writing)'])
    expect(groups.waiting).toEqual([])
    expect(groups.finished).toEqual([])
  })

  it('sorts applications by whose turn it is, newest first', () => {
    const applied = (id: string, more: Partial<Job> = {}) =>
      job(id, {
        stage: 'applied',
        appliedAt: '2026-12-27T09:00:00',
        ...more,
      })
    const groups = group(
      [
        applied('quiet'),
        applied('recent', { appliedAt: '2026-12-28T09:00:00' }),
        applied('answered', {
          repliedAt: '2026-12-28T09:00:00',
          appliedAt: '2026-12-10T09:00:00',
        }),
        applied('meet', { stage: 'interviewing', outcome: 'interview' }),
        applied('won', { stage: 'offer', outcome: 'offer' }),
        applied('no', { stage: 'closed', outcome: 'rejected' }),
        applied('no-early', { outcome: 'rejected' }),
        applied('silent', { stage: 'closed', outcome: 'no_response' }),
      ],
      [],
      { hidden: [job('old', { status: 'dismissed' })] },
    )
    expect(say(groups.turn)).toEqual([
      'meet: Interview (news)',
      'won: Offer (news)',
    ])
    expect(say(groups.waiting)).toEqual([
      'recent: Applied 2 days ago (news)',
      'quiet: Applied 3 days ago (news)',
      'answered: They replied (news)',
    ])
    expect(say(groups.finished)).toEqual([
      'no: They said no (news)',
      'no-early: They said no (news)',
      'silent: No answer (news)',
      'old: Removed (hidden)',
    ])
  })

  it('shows every job exactly once, also when news is due', () => {
    const jobs = [
      job('due', {
        stage: 'applied',
        appliedAt: '2026-12-10T09:00:00',
        followUpOn: '2026-12-29',
      }),
      job('cv'),
    ]
    const groups = group(jobs, [prepared('cv', {})])
    expect(
      Object.values(groups)
        .flat()
        .map((l) => l.job.id),
    ).toEqual(['cv', 'due'])
  })

  it('names the day of an interview that is still to come', () => {
    const meet = (interviewedOn: string | null) =>
      group([job('m', { stage: 'interviewing', interviewedOn })]).turn[0].note
    expect(meet('2027-01-06')).toBe('Interview 6 Jan')
    expect(meet('2026-12-10')).toBe('Interview')
    expect(meet(null)).toBe('Interview')
  })

  it('knows how far each job came, also after it ended', () => {
    const lines = group([job('cv'), job('new')], [prepared('cv', {})]).turn
    expect(lines.map(stepOf)).toEqual([0, -1])
    const applied = '2026-12-20T09:00:00'
    const jobs = [
      job('sent', { stage: 'applied', appliedAt: applied }),
      job('met', {
        stage: 'closed',
        outcome: 'rejected',
        appliedAt: applied,
        interviewedOn: '2026-12-28',
      }),
      job('won', { stage: 'offer', outcome: 'offer', appliedAt: applied }),
      job('new'),
    ]
    expect(jobs.map((j) => stepOf({ job: j }))).toEqual([1, 2, 3, -1])
    expect(tally(jobs)).toEqual({ applied: 3, interviews: 2 })
    expect(stepDays(jobs[1], '2026-12-19T09:00:00')).toEqual([
      '19 Dec',
      '20 Dec',
      '28 Dec',
      undefined,
    ])
  })

  it('lists what they asked for, important first, without guesses', () => {
    const need = (
      name: string,
      importance: string,
      status: string,
    ): EvaluatedRequirement =>
      ({
        need: name,
        importance,
        status,
        evidence:
          status === 'met' ? [{ kind: 'skill', id: 's', text: '' }] : [],
      }) as unknown as EvaluatedRequirement
    const all = [
      need('SAP', 'nice', 'gap'),
      need('Payroll', 'important', 'met'),
      need('Travel', 'important', 'unknown'),
      need('IFRS', 'important', 'partial'),
    ]
    expect(wantedList(all)).toEqual([
      { need: 'Payroll', have: true },
      { need: 'IFRS', have: false },
      { need: 'SAP', have: false },
    ])
    expect(wantedList(all, 1)).toHaveLength(1)
  })
})
