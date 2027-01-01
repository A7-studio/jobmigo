import type { ReactNode, Ref } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'
import { Ask, BIG, UnderJob } from '#/components/discovery/ask'
import { JobAsk } from '#/components/discovery/job-ask'
import type { Answer } from '#/components/discovery/job-ask'
import { Tile } from '#/components/discovery/job-card'
import { NEWS_WORDS } from '#/components/discovery/news-card'
import type { News } from '#/components/discovery/news-card'
import { KeptCv, useFiles } from '#/components/discovery/ready-card'
import { Icon } from '#/components/ui/icons'
import { payText, plain } from '#/lib/job-card'
import { getJob, getJobEvaluations } from '#/lib/jobs-api'
import type { Job } from '#/lib/jobs-api'
import { STEPS, stepDays, stepOf, wantedList } from '#/lib/my-jobs'
import type { JobLine } from '#/lib/my-jobs'
import { value } from '#/lib/use-today'

/** One job in full: where it stands, its one question, and what they asked for. */
export function JobPanel({
  line,
  busy,
  heading,
  answer,
  onSent,
  onNews,
  onRestore,
}: {
  line: JobLine
  busy: boolean
  heading: Ref<HTMLHeadingElement>
  answer: Answer
  onSent: () => void
  onNews: (news: News) => void
  onRestore: () => void
}) {
  const { job, card } = line
  const { files } = useFiles(job.id, null)
  const cv = files.find((f) => f.docType === 'cv')
  const fit = useQuery({
    queryKey: ['fit-evaluations', job.id],
    queryFn: () => value(getJobEvaluations(job.id)),
    retry: false,
  })
  const trackId =
    card && 'prepared' in card ? card.prepared.trackId : cv?.trackId
  const found = fit.data?.find((e) => e.trackId === trackId) ?? fit.data?.at(0)
  const wanted = wantedList(found?.requirements ?? [])
  // Without a fit check, the posting's own words say what the job is.
  const full = useQuery({
    queryKey: ['job-text', job.id],
    enabled: !fit.isPending && wanted.length === 0,
    queryFn: () => value(getJob(job.id)),
    retry: false,
  })
  const text = plain(full.data?.description ?? '')
  const pay = found?.checks.salary.quote
  // A ready CV is already shown in its question.
  const keptCv = card?.kind !== 'ready' && files.length > 0

  return (
    <article
      aria-labelledby="job-panel"
      className="flex flex-col gap-6 lg:rounded-2xl lg:border lg:border-border lg:bg-surface lg:p-6"
    >
      <header className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <Tile company={job.company} />
          <div className="min-w-0 break-words">
            <h2
              id="job-panel"
              ref={heading}
              tabIndex={-1}
              className="font-display text-[26px] leading-tight font-bold text-ink outline-none"
            >
              {job.title}
            </h2>
            <p className="text-ink">{job.company}</p>
          </div>
        </div>
        {pay || job.location ? (
          <p className="flex flex-wrap gap-x-5 gap-y-1 break-words text-body">
            {pay ? <strong className="text-ink">{payText(pay)}</strong> : null}
            {job.location ? <span>{job.location}</span> : null}
          </p>
        ) : null}
      </header>

      <Steps line={line} cvAt={cv?.createdAt} />

      <div className="rounded-2xl bg-accent-wash p-5 ring-1 ring-accent-light">
        <UnderJob value={true}>
          {card ? (
            <JobAsk
              key={card.key}
              card={card}
              busy={busy}
              answer={answer}
              onSent={onSent}
              onLater={null}
            />
          ) : (
            <Plain
              line={line}
              busy={busy}
              onNews={onNews}
              onRestore={onRestore}
            />
          )}
        </UnderJob>
      </div>

      {wanted.length > 0 || text || keptCv ? (
        <div
          className={`grid gap-6 ${keptCv ? 'sm:grid-cols-[minmax(0,1fr)_11rem]' : ''}`}
        >
          {wanted.length > 0 ? (
            <Section title="What they asked for">
              <ul className="flex flex-col gap-2.5">
                {wanted.map(({ need, have }) => (
                  <li key={need} className="flex gap-2.5 text-body">
                    <span
                      className={`mt-0.5 shrink-0 ${have ? 'text-good-ink' : 'text-warn-ink'}`}
                    >
                      <Icon name={have ? 'check' : 'x'} size={18} />
                    </span>
                    <span className="min-w-0 break-words">
                      <span className="sr-only">
                        {have ? 'You have it: ' : 'Not in your profile: '}
                      </span>
                      {need}
                      {have ? null : (
                        <span
                          aria-hidden="true"
                          className="block text-sm text-muted"
                        >
                          Not in your profile
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : (
            <Section title={text ? 'About the job' : ''}>
              <p className="line-clamp-6 break-words text-body">{text}</p>
            </Section>
          )}
          {keptCv ? <KeptCv job={job} files={files} /> : null}
        </div>
      ) : null}

      {line.asks === 'start' ? null : (
        <Link
          to="/jobs/$jobId"
          params={{ jobId: job.id }}
          className="inline-flex min-h-11 items-center self-start text-sm font-bold text-accent-soft-ink underline"
        >
          Notes, people and the posting
        </Link>
      )}
    </article>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      {title ? (
        <h3 className="mb-2.5 font-display text-lg font-bold text-ink">
          {title}
        </h3>
      ) : null}
      {children}
    </section>
  )
}

function Steps({ line, cvAt }: { line: JobLine; cvAt?: string }) {
  const at = stepOf(line)
  const days = stepDays(line.job, cvAt)
  return (
    <ol aria-label="Where it stands" className="grid grid-cols-4">
      {STEPS.map((name, i) => {
        const done = i <= at
        return (
          <li key={name} className="text-sm leading-snug">
            <span aria-hidden="true" className="mb-2 flex items-center">
              <span
                className={`size-3.5 shrink-0 rounded-full border-2 ${done ? 'border-accent-strong bg-accent-strong' : 'border-border-strong'}`}
              />
              {i < STEPS.length - 1 ? (
                <span
                  className={`h-0.5 flex-1 ${i < at ? 'bg-accent-strong' : 'bg-border-strong'}`}
                />
              ) : null}
            </span>
            <span className={done ? 'font-bold text-ink' : 'text-muted'}>
              {name}
              {done ? <span className="sr-only">, done</span> : null}
            </span>
            {done && days[i] ? (
              <span className="block text-[13px] text-muted">{days[i]}</span>
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}

/** A job with no card of its own: news to tell, a start to make, or nothing to do. */
function Plain({
  line: { job, asks },
  busy,
  onNews,
  onRestore,
}: {
  line: JobLine
  busy: boolean
  onNews: (news: News) => void
  onRestore: () => void
}) {
  if (asks === 'writing') {
    return (
      <Ask question="We are writing this CV">
        <p className="text-ink">
          It takes a few minutes. You can close this page. We bring it to Today
          when it is ready.
        </p>
      </Ask>
    )
  }
  if (asks === 'start') {
    return (
      <Ask question="Want a CV for this one?">
        <p className="text-ink">Check how well it fits, then we write it.</p>
        <Link to="/jobs/$jobId" params={{ jobId: job.id }} className={BIG}>
          Start
        </Link>
      </Ask>
    )
  }
  if (asks === 'hidden') {
    return (
      <Ask question="You removed this job">
        <button
          type="button"
          className={`${BTN} self-start`}
          disabled={busy}
          onClick={onRestore}
        >
          Put it back
        </button>
      </Ask>
    )
  }
  const { question, hint, news } = newsAsk(job)
  return (
    <Ask question={question}>
      {hint ? <p className="text-ink">{hint}</p> : null}
      <div className="flex flex-wrap gap-3">
        {news.map((kind, i) => (
          <button
            key={kind}
            type="button"
            className={`${i === 0 ? BTN_PRIMARY : BTN} min-w-32 flex-1`}
            disabled={busy}
            onClick={() => onNews(kind)}
          >
            {NEWS_WORDS[kind]}
          </button>
        ))}
      </div>
    </Ask>
  )
}

/** What to ask about news. What the job already says is not offered again. */
function newsAsk(job: Job): { question: string; hint?: string; news: News[] } {
  if (job.stage === 'closed' || job.outcome === 'rejected') {
    return {
      question: 'This one is finished',
      hint: 'Did they come back to you after all?',
      news: ['interview', 'offer'],
    }
  }
  if (job.stage === 'offer') {
    return {
      question: 'You got the offer',
      hint: 'Well done. Tell us only if it changes.',
      news: ['rejected'],
    }
  }
  if (job.stage === 'interviewing') {
    return {
      question: 'How did the interview go?',
      hint: 'Tell us when you hear from them.',
      news: ['offer', 'rejected'],
    }
  }
  return {
    question: 'Did they answer?',
    hint: 'Nothing yet? Leave it. We ask you again on Today.',
    news: ['interview', 'offer', 'rejected'],
  }
}
