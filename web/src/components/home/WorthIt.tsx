import type { ReactNode } from 'react'
import { Reveal } from './Reveal'
import { H2, TryButton, WRAP } from './Start'

const ASKS: { ask: string; have: ReactNode; gap?: boolean }[] = [
  {
    ask: '3 years in accounts',
    have: 'Accounts Assistant, Tumaini Traders, 2021 to 2025',
  },
  {
    ask: 'Payroll and tax returns',
    have: 'Ran payroll for 48 staff and filed PAYE',
  },
  {
    ask: 'SAP',
    have: (
      <>
        <strong className="text-accent-soft-ink">Nothing yet.</strong> Used it?
        Tell us in one line. If not, it stays off your CV
      </>
    ),
    gap: true,
  },
]

/** What the fit check shows, and one line of a CV before and after. */
export function WorthIt() {
  return (
    <section aria-labelledby="fit-h" className="py-14 md:py-20">
      <div
        className={`${WRAP} grid items-start gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16`}
      >
        <div className="flex flex-col items-start gap-4 text-lg text-body lg:sticky lg:top-28">
          <h2 id="fit-h" className={H2}>
            Know if it is worth applying
          </h2>
          <p>
            Before you spend time on a job, see each thing they ask for beside
            the line in your CV that answers it. If something is missing, we say
            so.
          </p>
          <p>We never add experience you do not have.</p>
          <TryButton>Check a job free</TryButton>
        </div>
        <div>
          <ul className="border-t-2 border-ink">
            {ASKS.map((row, i) => (
              <Reveal
                as="li"
                key={row.ask}
                delay={i * 200}
                className="grid gap-x-6 gap-y-2 border-b border-border-strong py-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]"
              >
                <div>
                  <span className="block text-sm text-muted">They ask for</span>
                  <strong
                    className={row.gap ? 'text-accent-soft-ink' : 'text-ink'}
                  >
                    {row.ask}
                  </strong>
                </div>
                <div>
                  <span className="block text-sm text-muted">Your CV says</span>
                  {row.have}
                </div>
              </Reveal>
            ))}
          </ul>
          <h3 className="mt-8 font-sans text-[15px] font-bold">
            What you wrote
          </h3>
          <p className="text-muted">
            Did salaries for 48 people every month and the PAYE things for KRA
          </p>
          <Reveal>
            <h3 className="mt-4 font-sans text-[15px] font-bold">
              What the employer reads
            </h3>
            <p className="mt-1 font-display text-[22px] leading-snug font-medium text-ink">
              Ran <span className="pencil">monthly payroll</span> for 48 staff
              and filed <span className="pencil">PAYE returns</span> with KRA
            </p>
          </Reveal>
          <p className="mt-4 text-sm text-muted">
            A made-up example. Yours uses your own CV
          </p>
        </div>
      </div>
    </section>
  )
}
