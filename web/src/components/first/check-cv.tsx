import type { ReactNode, Ref } from 'react'
import { Link } from '@tanstack/react-router'
import { Ask, BIG, BIG_PLAIN } from '#/components/discovery/ask'
import { datesLabel } from '#/lib/profile-view'
import type { Profile } from '#/lib/profile-view'

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold text-muted">{title}</h3>
      {children}
    </div>
  )
}

const LINES = 'm-0 list-disc pl-5 text-sm text-body'

/** Everything we read, so that "Yes" is said about all of it. */
export function CvFacts({ profile: p }: { profile: Profile }) {
  return (
    <div
      role="region"
      aria-label="What we read"
      tabIndex={0}
      className="flex max-h-[52vh] flex-col gap-5 overflow-y-auto rounded-2xl border border-border bg-surface p-5 break-words"
    >
      {p.headline || p.summary ? (
        <div>
          {p.headline ? (
            <p className="font-bold text-ink">{p.headline}</p>
          ) : null}
          {p.summary ? <p className="text-sm text-body">{p.summary}</p> : null}
        </div>
      ) : null}
      {p.experiences.length > 0 ? (
        <Part title="Work">
          {p.experiences.map((job) => {
            const dates = datesLabel(job.start, job.end, job.isCurrent)
            return (
              <div key={job.id}>
                <p className="font-bold text-ink">{job.role}</p>
                <p className="text-sm text-muted">
                  {[job.company, dates].filter(Boolean).join(' · ')}
                </p>
                {job.bullets.length > 0 ? (
                  <ul className={`${LINES} mt-1`}>
                    {job.bullets.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )
          })}
        </Part>
      ) : null}
      {p.achievements.length > 0 ? (
        <Part title="Achievements">
          <ul className={LINES}>
            {p.achievements.map((a) => (
              <li key={a.id}>{a.text}</li>
            ))}
          </ul>
        </Part>
      ) : null}
      {p.skills.length > 0 ? (
        <Part title="Skills">
          <p className="text-sm text-body">
            {p.skills.map((s) => s.name).join(', ')}
          </p>
        </Part>
      ) : null}
      {p.education.length > 0 ? (
        <Part title="School">
          <ul className={LINES}>
            {p.education.map((e) => (
              <li key={e.id}>
                {[
                  e.qualification,
                  e.institution,
                  datesLabel(e.start, e.end, false),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </li>
            ))}
          </ul>
        </Part>
      ) : null}
      {p.projects.length > 0 ? (
        <Part title="Projects">
          <ul className={LINES}>
            {p.projects.map((x) => (
              <li key={x.id}>
                <strong className="text-ink">{x.name}</strong>
                {x.description ? `: ${x.description}` : ''}
              </li>
            ))}
          </ul>
        </Part>
      ) : null}
    </div>
  )
}

export function CheckCv({
  heading,
  profile,
  busy,
  onYes,
  children,
}: {
  heading: Ref<HTMLHeadingElement>
  profile: Profile
  busy: boolean
  onYes: () => void
  children: ReactNode
}) {
  return (
    <Ask about="2 of 3" question="Did we read it right?" heading={heading}>
      <CvFacts profile={profile} />
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" className={BIG} disabled={busy} onClick={onYes}>
          {busy ? 'Saving…' : 'Yes'}
        </button>
        <Link to="/profile" className={BIG_PLAIN}>
          Change something
        </Link>
      </div>
      {children}
    </Ask>
  )
}
