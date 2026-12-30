import { Link } from '@tanstack/react-router'
import { Wordmark } from '#/components/Migo'
import { ThemeToggle } from '#/components/ThemeToggle'
import { TryButton, WRAP } from './Start'

const LINK =
  'inline-flex min-h-11 items-center font-semibold text-ink hover:text-accent-strong'

/** On a phone only sign in and the theme stay: the page itself is the menu. */
export function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg">
      <div className={`${WRAP} flex h-16 items-center gap-3 lg:h-18 lg:gap-7`}>
        <a
          href="#top"
          aria-label="Jobmigo home"
          className="mr-auto inline-flex min-h-11 items-center"
        >
          <Wordmark />
        </a>
        <nav aria-label="Site" className="flex items-center gap-7">
          <Link to="/open-jobs" className={`${LINK} max-lg:hidden`}>
            Jobs
          </Link>
          <a href="#pricing" className={`${LINK} max-lg:hidden`}>
            Pricing
          </a>
          <a href="#questions" className={`${LINK} max-lg:hidden`}>
            Questions
          </a>
          <Link to="/sign-in" className={LINK}>
            Sign in
          </Link>
        </nav>
        <ThemeToggle />
        <TryButton className="min-h-11! px-5! max-lg:hidden">
          Add your CV
        </TryButton>
      </div>
    </header>
  )
}
