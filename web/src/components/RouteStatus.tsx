import { useEffect, useState } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'

/**
 * A thin bar along the top while a page change waits on the server (the session
 * check, a page's loader). Quick changes never show it: it waits 150 ms first.
 */
export function NavProgress() {
  const pending = useRouterState({ select: (s) => s.status === 'pending' })
  const [shown, setShown] = useState(false)

  useEffect(() => {
    if (!pending) {
      setShown(false)
      return
    }
    const timer = window.setTimeout(() => setShown(true), 150)
    return () => window.clearTimeout(timer)
  }, [pending])

  return (
    <div
      role="progressbar"
      aria-label="Loading the page"
      aria-hidden={!shown}
      className={`pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] transition-opacity duration-200 ${shown ? 'opacity-100' : 'opacity-0'}`}
    >
      <div
        className={`h-full bg-accent-strong transition-[width] ease-out motion-reduce:transition-none ${shown ? 'w-4/5 duration-[2500ms]' : 'w-0 duration-0'}`}
      />
    </div>
  )
}

/** The page for an address that does not exist. */
export function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-start justify-center gap-3 p-6">
      <p className="text-sm font-bold text-faint">404</p>
      <h1 className="font-display text-3xl font-bold text-ink">
        We could not find that page
      </h1>
      <p className="text-muted">
        The link may be old or mistyped. Your jobs and CV are safe.
      </p>
      <div className="mt-2 flex flex-wrap gap-3">
        <Link
          to="/today"
          className="inline-flex min-h-11 items-center rounded-full bg-accent-strong px-5 font-bold text-on-fill hover:bg-accent-strong-hover"
        >
          Go to Today
        </Link>
        <Link
          to="/"
          className="inline-flex min-h-11 items-center rounded-full border border-border-strong px-5 font-bold text-ink hover:bg-surface-muted"
        >
          Home page
        </Link>
      </div>
    </main>
  )
}
