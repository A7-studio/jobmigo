import { describe, expect, it } from 'vitest'
import type { Job } from '#/lib/jobs-api'
import { jobGroups } from '#/lib/my-jobs'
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
  lines.map((l) => `${l.job.id}: ${l.note} (${l.press})`)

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
      'sent: Did you send it? (today)',
      'cv: CV is ready (today)',
      'fix: 2 lines need you (today)',
      'unsure: Still want it? (today)',
      'broke: CV did not finish (today)',
      'who: Check your profile (today)',
      'new: Not started (page)',
    ])
    expect(say(groups.writing)).toEqual(['busy:  (page)'])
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
      'meet: Interview (tell)',
      'won: Offer (tell)',
    ])
    expect(say(groups.waiting)).toEqual([
      'recent: Applied 2 days ago (tell)',
      'quiet: Applied 3 days ago (tell)',
      'answered: They replied (tell)',
    ])
    expect(say(groups.finished)).toEqual([
      'no: They said no (tell)',
      'no-early: They said no (tell)',
      'silent: No answer (tell)',
      'old: Hidden (hidden)',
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
})
