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

const TIERS = [
  {
    name: 'Free',
    price: 'KES 0',
    note: 'No card, no account to start',
    points: [
      'A daily list of jobs that match you',
      '5 fit checks a month',
      'One CV and cover letter, on screen',
      'Track every application',
    ],
  },
  {
    name: '7 days',
    price: 'KES 249',
    note: 'About KES 36 a day',
    points: [
      'A daily list of jobs that match you',
      '20 fit checks',
      '10 CVs and cover letters, to download',
      '6 messages to people at the company',
    ],
  },
  {
    name: '30 days',
    price: 'KES 699',
    note: 'About KES 23 a day',
    badge: 'Most popular',
    points: [
      'A daily list of jobs that match you',
      '60 fit checks',
      '30 CVs and cover letters',
      '20 messages to people at the company',
    ],
  },
  {
    name: '90 days',
    price: 'KES 1,699',
    note: 'About KES 19 a day. Saves about KES 400',
    points: [
      'The same allowance as 30 days',
      'The allowance renews every 30 days',
      '60 fit checks and 30 CVs a month',
      '20 messages a month to people at the company',
    ],
  },
] as const

export function Pricing() {
  return (
    <Reveal>
      <section
        id="pricing"
        aria-labelledby="pricing-h"
        className="flex flex-col gap-6 pb-20 md:pb-24"
      >
        <div className="flex flex-col gap-2">
          <h2
            id="pricing-h"
            className="text-3xl leading-tight font-bold md:text-4xl"
          >
            Pay for the weeks you are searching.
          </h2>
          <p className="max-w-2xl text-base leading-relaxed text-body">
            Passes, not subscriptions: nothing renews on its own, and nothing
            you made is deleted when a pass ends. Prices include taxes. Paid
            passes open soon, payable by M-Pesa or card.
          </p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {TIERS.map((tier) => (
            <li
              key={tier.name}
              className={`flex flex-col gap-3 rounded-xl border bg-surface p-5 ${
                'badge' in tier
                  ? 'border-accent-strong shadow-md'
                  : 'border-border'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-semibold">{tier.name}</h3>
                {'badge' in tier ? (
                  <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold text-accent-soft-ink">
                    {tier.badge}
                  </span>
                ) : null}
              </div>
              <p className="font-display text-3xl font-bold text-ink">
                {tier.price}
              </p>
              <p className="text-sm text-muted">{tier.note}</p>
              <ul className="flex flex-col gap-1.5 text-sm text-body">
                {tier.points.map((point) => (
                  <li key={point} className="flex gap-2">
                    <span
                      aria-hidden="true"
                      className="font-bold text-accent-strong"
                    >
                      ✓
                    </span>
                    {point}
                  </li>
                ))}
              </ul>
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
