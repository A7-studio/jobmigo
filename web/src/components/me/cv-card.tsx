import { Link } from '@tanstack/react-router'
import { BTN_PRIMARY } from '#/components/cv/parts'
import { toCheck } from '#/lib/me-view'
import type { Profile } from '#/lib/profile-view'
import { CARD_BOX } from './row'

/** The CV every other CV is written from, as a page that can be seen. */
export function CvCard({
  profile,
  missing,
  name,
}: {
  profile: Profile | undefined
  missing: boolean
  name: string
}) {
  const check = profile ? toCheck(profile) : 0
  return (
    <section
      aria-labelledby="your-cv"
      className={`${CARD_BOX} grid items-center gap-6 p-5 sm:p-6 ${profile ? 'sm:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]' : ''}`}
    >
      <div>
        <h2
          id="your-cv"
          className="font-display text-2xl leading-tight font-bold text-ink"
        >
          Your CV
        </h2>
        <p className="mt-2 mb-5 text-body">
          {missing
            ? 'Everything starts with it. We read it, find jobs that fit, and write a CV for each one.'
            : check > 0
              ? `We read it for you. ${check === 1 ? 'One thing still needs' : `${check} things still need`} your eye before we use ${check === 1 ? 'it' : 'them'}.`
              : 'Every CV we write starts from this one. Keep it right and the rest follows.'}
        </p>
        <Link to={missing ? '/onboarding' : '/profile'} className={BTN_PRIMARY}>
          {missing
            ? 'Add my CV'
            : check > 0
              ? 'Check my CV'
              : 'Read or change it'}
        </Link>
      </div>
      {profile ? <Paper profile={profile} name={name} /> : null}
    </section>
  )
}

/** A small picture of the page. The button next to it opens the real thing. */
function Paper({ profile, name }: { profile: Profile; name: string }) {
  const title =
    'mt-2.5 border-b border-[#e3dfd2] pb-0.5 font-bold text-[#1a1a18]'
  return (
    // Paper stays paper in the dark theme.
    <div
      aria-hidden="true"
      className="h-64 overflow-hidden rounded-md bg-[#fffefa] p-4 text-[9px] leading-normal break-words text-[#33332f] shadow-md ring-1 ring-black/10 select-none sm:h-72"
    >
      <p className="font-display text-base leading-tight font-bold text-[#1a1a18]">
        {name}
      </p>
      {profile.headline ? (
        <p className="line-clamp-2 font-bold text-[#8a3b1e]">
          {profile.headline}
        </p>
      ) : null}
      {profile.experiences.slice(0, 3).map((job) => (
        <div key={job.id}>
          <p className={title}>
            {[job.role, job.company].filter(Boolean).join(', ')}
          </p>
          {job.bullets.slice(0, 3).map((line, i) => (
            <p key={i} className="mt-0.5 line-clamp-2">
              • {line}
            </p>
          ))}
        </div>
      ))}
      {profile.skills.length > 0 ? (
        <>
          <p className={title}>Skills</p>
          <p className="mt-0.5">
            {profile.skills.map((skill) => skill.name).join(', ')}
          </p>
        </>
      ) : null}
      {profile.education.length > 0 ? (
        <>
          <p className={title}>Education</p>
          {profile.education.map((e) => (
            <p key={e.id} className="mt-0.5">
              {[e.qualification, e.institution].filter(Boolean).join(', ')}
            </p>
          ))}
        </>
      ) : null}
    </div>
  )
}
