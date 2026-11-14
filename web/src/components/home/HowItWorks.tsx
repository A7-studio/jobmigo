import { Reveal } from './Reveal'
import { TryButton } from './Start'

const STEPS = [
  {
    title: 'Add your CV',
    body: 'PDF or Word. Migo reads it in about a minute, and you confirm the facts.',
  },
  {
    title: 'See jobs that fit',
    body: 'Get a daily list matched to you, or paste a link to any job you have found.',
  },
  {
    title: 'Apply with a CV for that job',
    body: 'Check your fit, get a CV and cover letter written for the job, and send them yourself.',
  },
]

export function HowItWorks() {
  return (
    <Reveal>
      <section
        id="how"
        aria-labelledby="how-h"
        className="flex flex-col gap-6 pb-20 md:pb-24"
      >
        <h2 id="how-h" className="text-3xl leading-tight font-bold md:text-4xl">
          How it works: three steps.
        </h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5"
            >
              <span className="grid size-9 place-items-center rounded-full bg-accent-soft font-display text-lg font-bold text-accent-soft-ink">
                {index + 1}
              </span>
              <h3 className="text-lg font-semibold">{step.title}</h3>
              <p className="text-sm leading-relaxed text-body">{step.body}</p>
            </li>
          ))}
        </ol>
        <div>
          <TryButton />
        </div>
      </section>
    </Reveal>
  )
}
