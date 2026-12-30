import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { BTN } from '#/components/cv/parts'
import { NEWS_WORDS } from '#/components/discovery/news-card'
import type { News } from '#/components/discovery/news-card'
import type { JobLine } from '#/lib/my-jobs'

const ROW =
  'flex min-h-16 w-full items-center justify-between gap-4 py-2 text-left hover:bg-surface-muted'

/** One job as one thing to press. What it says on the right is what comes next. */
export function JobLineRow({
  line,
  open,
  busy,
  onToggle,
  onNews,
  onRestore,
}: {
  line: JobLine
  open: boolean
  busy: boolean
  onToggle: () => void
  onNews: (news: News) => void
  onRestore: () => void
}) {
  const { job, note, press } = line
  const text = (
    <>
      <span className="min-w-0 break-words">
        <span className="block font-bold text-ink">{job.title}</span>
        <span className="text-sm text-muted">{job.company}</span>
      </span>
      {note ? (
        <span className="max-w-[45%] shrink-0 text-right text-sm font-bold text-accent-soft-ink">
          {note}
        </span>
      ) : null}
    </>
  )
  if (press === 'today') {
    return (
      <li className="border-b border-border">
        <Link to="/today" search={{ job: job.id }} className={ROW}>
          {text}
        </Link>
      </li>
    )
  }
  if (press === 'page') {
    return (
      <li className="border-b border-border">
        <Link to="/jobs/$jobId" params={{ jobId: job.id }} className={ROW}>
          {text}
        </Link>
      </li>
    )
  }
  return (
    <li className="border-b border-border">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={ROW}
      >
        {text}
      </button>
      {open ? (
        <div className="flex flex-col gap-2 pb-3">
          {press === 'hidden' ? (
            <button
              type="button"
              className={`${BTN} self-start`}
              disabled={busy}
              onClick={onRestore}
            >
              Put it back
            </button>
          ) : (
            <NewsChoices line={line} busy={busy} onNews={onNews} />
          )}
          <PageLink jobId={job.id}>Your CV, notes and the posting</PageLink>
        </div>
      ) : null}
    </li>
  )
}

function NewsChoices({
  line: { job },
  busy,
  onNews,
}: {
  line: JobLine
  busy: boolean
  onNews: (news: News) => void
}) {
  // What it already says is not offered again.
  const now: News | null =
    job.outcome === 'rejected'
      ? 'rejected'
      : job.stage === 'offer'
        ? 'offer'
        : job.stage === 'interviewing'
          ? 'interview'
          : null
  const ask =
    job.stage === 'interviewing' || job.stage === 'offer'
      ? 'What happened?'
      : 'Did they answer?'
  return (
    <div role="group" aria-label={`${ask} ${job.company}`}>
      <p className="mb-2 font-bold text-ink">{ask}</p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(NEWS_WORDS) as News[])
          .filter((news) => news !== now)
          .map((news) => (
            <button
              key={news}
              type="button"
              className={BTN}
              disabled={busy}
              onClick={() => onNews(news)}
            >
              {NEWS_WORDS[news]}
            </button>
          ))}
      </div>
    </div>
  )
}

const PageLink = ({
  jobId,
  children,
}: {
  jobId: string
  children: ReactNode
}) => (
  <Link
    to="/jobs/$jobId"
    params={{ jobId }}
    className="inline-flex min-h-11 items-center self-start text-sm font-bold text-accent-soft-ink underline"
  >
    {children}
  </Link>
)
