import { Link } from '@tanstack/react-router'
import { CvDemo } from './CvDemo'
import { StickyTry, TryButton, WRAP } from './Start'

export function Hero() {
  return (
    <section aria-labelledby="hero" className="py-8 lg:py-16">
      <div
        className={`${WRAP} grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16`}
      >
        <div className="flex flex-col items-start gap-6">
          <h1
            id="hero"
            className="text-[40px] leading-[1.1] font-semibold tracking-tight text-balance md:text-6xl"
          >
            Pick a job. Get the CV written for it
          </h1>
          <p className="max-w-xl text-lg leading-relaxed text-body">
            Jobmigo finds jobs that fit your experience in Kenya, across Africa
            and remote. Then it writes a CV and cover letter for each one, using
            only facts you confirm.
          </p>
          <div className="relative flex flex-wrap gap-3 max-sm:w-full">
            <TryButton className="max-sm:w-full" />
            <Link
              to="/open-jobs"
              className="inline-flex min-h-13 items-center justify-center rounded-full border border-border-strong px-7 text-base font-bold text-ink transition-colors hover:bg-surface-sunken max-sm:w-full"
            >
              See open jobs
            </Link>
            <StickyTry />
          </div>
          <p className="text-[15px] text-muted">
            No account or card needed to check your first job
          </p>
        </div>
        <CvDemo />
      </div>
    </section>
  )
}
