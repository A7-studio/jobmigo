import { Link } from '@tanstack/react-router'
import { Migo } from '#/components/Migo'
import { Reveal } from './Reveal'

const PRIMARY =
  'inline-flex min-h-12 items-center rounded-full bg-accent-strong px-6 text-base font-bold text-white transition-colors hover:bg-accent-strong-hover'

/** The one thing the page asks for: try it with your own CV, before any account. */
export function TryButton({ children = 'Try it free' }: { children?: string }) {
  return (
    <Link to="/try" className={PRIMARY}>
      {children}
    </Link>
  )
}

const FREE = [
  {
    title: 'Without an account',
    body: 'Add your CV and check your fit for up to three jobs. Nothing to pay and no card.',
  },
  {
    title: 'With a free account',
    body: 'A daily list of jobs that match you, plus a monthly allowance of fit checks, tailored CVs, cover letters and messages.',
  },
  {
    title: 'When you need more',
    body: 'Paid passes with a bigger allowance and document downloads are being added, payable by M-Pesa or card.',
  },
]

export function FreeToStart() {
  return (
    <Reveal>
      <section
        id="free"
        aria-labelledby="free-h"
        className="flex flex-col gap-6 pb-20 md:pb-24"
      >
        <h2
          id="free-h"
          className="text-3xl leading-tight font-bold md:text-4xl"
        >
          Free to start.
        </h2>
        <ul className="grid gap-4 md:grid-cols-3">
          {FREE.map((item) => (
            <li
              key={item.title}
              className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-5"
            >
              <h3 className="text-lg font-semibold">{item.title}</h3>
              <p className="text-sm leading-relaxed text-body">{item.body}</p>
            </li>
          ))}
        </ul>
        <div>
          <TryButton />
        </div>
      </section>
    </Reveal>
  )
}

export function FinalCall() {
  return (
    <section
      aria-labelledby="final-h"
      className="mb-16 flex flex-wrap items-center gap-6 rounded-2xl bg-accent-wash p-6 sm:p-10"
    >
      <Migo size={72} />
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-2">
        <h2
          id="final-h"
          className="text-3xl leading-tight font-bold md:text-4xl"
        >
          See how you fit your next job.
        </h2>
        <p className="text-base leading-relaxed text-body">
          It takes about two minutes, and you do not need an account to try.
        </p>
      </div>
      <TryButton>Try it with your CV</TryButton>
    </section>
  )
}
