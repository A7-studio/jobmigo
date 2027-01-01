import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Migo } from '#/components/Migo'

export const WRAP = 'mx-auto w-full max-w-[1160px] px-4 sm:px-6'
export const H2 =
  'text-3xl leading-[1.12] font-semibold text-balance md:text-[44px]'
/** A full-width stripe, so the page has a rhythm without boxes. */
export const BAND = 'border-y border-border bg-surface'

/** The one thing the page asks for: your own CV, before any account. */
export function TryButton({
  children = 'Add your CV free',
  className = '',
}: {
  children?: string
  className?: string
}) {
  return (
    <Link
      to="/try"
      className={`inline-flex min-h-13 items-center justify-center rounded-full bg-accent-strong px-7 text-base font-bold text-on-fill transition-colors hover:bg-accent-strong-hover ${className}`}
    >
      {children}
    </Link>
  )
}

/** On a phone the button stays in reach once the first one has scrolled away. */
export function StickyTry() {
  const mark = useRef<HTMLSpanElement>(null)
  const [past, setPast] = useState(false)
  useEffect(() => {
    const el = mark.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) =>
      setPast(!entry.isIntersecting && entry.boundingClientRect.top < 0),
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return (
    <>
      <span
        ref={mark}
        aria-hidden="true"
        className="absolute bottom-0 left-0 size-px"
      />
      {past ? (
        <div className="toast-in fixed inset-x-0 bottom-0 z-40 border-t border-border bg-bg px-4 py-3 lg:hidden">
          <TryButton className="w-full" />
        </div>
      ) : null}
    </>
  )
}

export function FinalCall() {
  return (
    <section
      aria-labelledby="final-h"
      className="bg-accent-soft py-14 md:py-20"
    >
      <div className={`${WRAP} flex flex-wrap items-center gap-8`}>
        <Migo size={96} />
        <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-2">
          <h2 id="final-h" className={H2}>
            Your next job needs its own CV
          </h2>
          <p className="text-accent-soft-ink">
            Add the CV you already have. You can start without an account
          </p>
        </div>
        <TryButton className="max-sm:w-full" />
      </div>
    </section>
  )
}
