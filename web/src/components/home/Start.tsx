import { Link } from '@tanstack/react-router'
import { Migo } from '#/components/Migo'
import { PassPrices } from '#/components/PassPrices'
import { Reveal } from './Reveal'

const PRIMARY =
  'inline-flex min-h-12 items-center rounded-full bg-accent-strong px-6 text-base font-bold text-on-fill transition-colors hover:bg-accent-strong-hover'

/** The one thing the page asks for: try it with your own CV, before any account. */
export function TryButton({ children = 'Try it free' }: { children?: string }) {
  return (
    <Link to="/try" className={PRIMARY}>
      {children}
    </Link>
  )
}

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
            you made is deleted when a pass ends. Pay by M-Pesa or card in
            shillings, or by card in dollars.
          </p>
        </div>
        <PassPrices />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <TryButton />
          <Link
            to="/pricing"
            className="inline-flex min-h-11 items-center font-bold text-accent-strong underline"
          >
            Questions about paying? Read the FAQ
          </Link>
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
