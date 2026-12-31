import { useState } from 'react'
import type { Ref } from 'react'
import { BTN } from '#/components/cv/parts'
import type { Job } from '#/lib/jobs-api'
import type { NEWS } from '#/lib/tracking-view'
import { appliedNote } from '#/lib/tracking-view'
import { Ask, BIG } from './ask'

export type News = keyof typeof NEWS
export const NEWS_WORDS: Record<News, string> = {
  interview: 'Interview',
  rejected: 'They said no',
  offer: 'Offer',
}

/** Every application due for news, on one screen. Silence means "nothing yet". */
export function NewsCard({
  jobs,
  busy,
  heading,
  onDone,
}: {
  jobs: readonly Job[]
  busy: boolean
  heading: Ref<HTMLHeadingElement>
  onDone: (news: Readonly<Record<string, News | undefined>>) => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const [news, setNews] = useState<Record<string, News | undefined>>({})
  const any = Object.values(news).some(Boolean)
  return (
    <Ask
      about="All your applications together"
      question={
        jobs.length === 1 ? 'Any news from them?' : 'Any news from these?'
      }
      heading={heading}
    >
      <p className="text-ink">
        {jobs.length === 1
          ? 'Tap the job if they answered.'
          : 'Tap only the ones that answered.'}
      </p>
      <ul className="flex flex-col gap-2">
        {jobs.map((job) => {
          const said = news[job.id]
          return (
            <li key={job.id}>
              <button
                type="button"
                aria-expanded={open === job.id}
                onClick={() => setOpen(open === job.id ? null : job.id)}
                className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl border border-border-strong bg-surface px-4 py-2 text-left hover:bg-surface-muted"
              >
                <span className="min-w-0 break-words">
                  <span className="block font-bold text-ink">{job.title}</span>
                  <span className="text-sm text-muted">
                    {[job.company, appliedNote(job.appliedAt)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-bold text-accent-soft-ink">
                  {said ? NEWS_WORDS[said] : ''}
                </span>
              </button>
              {open === job.id ? (
                <div
                  role="group"
                  aria-label={`News from ${job.company}`}
                  className="flex flex-wrap gap-2 py-2"
                >
                  {(Object.keys(NEWS_WORDS) as News[]).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      aria-pressed={said === kind}
                      className={BTN}
                      onClick={() => {
                        setNews({
                          ...news,
                          [job.id]: said === kind ? undefined : kind,
                        })
                        setOpen(null)
                      }}
                    >
                      {NEWS_WORDS[kind]}
                    </button>
                  ))}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      <button
        type="button"
        className={BIG}
        disabled={busy}
        onClick={() => onDone(news)}
      >
        {any ? 'Done' : 'No news'}
      </button>
    </Ask>
  )
}
