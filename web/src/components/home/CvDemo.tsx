import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Migo } from '#/components/Migo'
import { FACTS, SAMPLE_JOBS } from './samples'

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Where Migo looks for each job, left to right. */
const LOOKS = [-1.6, -0.6, 0.6]

/**
 * One CV, three jobs. Choosing a job moves the same lines into a new order: nothing is
 * added. It plays through the jobs once when it is first seen, then waits.
 */
export function CvDemo() {
  const [chosen, setChosen] = useState(0)
  const [touched, setTouched] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const lines = useRef<HTMLUListElement>(null)
  const places = useRef(new Map<string, number>())
  const job = SAMPLE_JOBS[chosen]

  // Slide each line from where it was to where it is now.
  useLayoutEffect(() => {
    const now = new Map<string, number>()
    for (const li of lines.current?.querySelectorAll('li') ?? []) {
      const key = li.dataset.fact ?? ''
      now.set(key, li.offsetTop)
      const by = (places.current.get(key) ?? li.offsetTop) - li.offsetTop
      if (by !== 0 && !calm()) {
        li.animate(
          [{ transform: `translateY(${by}px)` }, { transform: 'none' }],
          { duration: 450, easing: 'cubic-bezier(.2,.7,.3,1)' },
        )
      }
    }
    places.current = now
  }, [chosen])

  useEffect(() => {
    const el = paper.current
    if (touched || !el || calm()) return
    if (typeof IntersectionObserver === 'undefined') return
    let timers: number[] = []
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        seen.disconnect()
        timers = [1, 2, 0].map((next, i) =>
          window.setTimeout(() => setChosen(next), 2200 * (i + 1)),
        )
      },
      { threshold: 0.5 },
    )
    seen.observe(el)
    return () => {
      seen.disconnect()
      timers.forEach((t) => window.clearTimeout(t))
    }
  }, [touched])

  // The person takes over as soon as they point at it or reach it with the keyboard.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const mine = () => setTouched(true)
    el.addEventListener('pointerenter', mine, { once: true })
    el.addEventListener('focusin', mine, { once: true })
    return () => {
      el.removeEventListener('pointerenter', mine)
      el.removeEventListener('focusin', mine)
    }
  }, [])

  return (
    <div
      ref={box}
      className="rounded-3xl bg-accent-soft p-4 text-accent-soft-ink sm:p-5"
    >
      <p id="demo-h" className="mb-3 px-1 text-[15px] font-bold">
        Try it: choose a job and watch the same CV change
      </p>
      <div
        role="group"
        aria-labelledby="demo-h"
        className="mb-4 grid gap-2 sm:grid-cols-3"
      >
        {SAMPLE_JOBS.map((sample, i) => (
          <button
            key={sample.title}
            type="button"
            aria-pressed={i === chosen}
            onClick={() => {
              setTouched(true)
              setChosen(i)
            }}
            className={`min-h-13 rounded-xl border px-3.5 py-2 text-left leading-tight transition-colors ${
              i === chosen
                ? 'border-transparent bg-surface text-ink'
                : 'border-accent-mid hover:bg-accent-wash'
            }`}
          >
            <span className="block text-[15px] font-bold">{sample.title}</span>
            <span className="text-[13px]">{sample.company}</span>
          </button>
        ))}
      </div>
      {/* Paper stays paper in the dark theme. */}
      <div
        ref={paper}
        className="relative rounded-lg bg-[#fffefa] px-5 py-6 text-[15px] leading-normal text-[#33332f] shadow-md sm:min-h-[380px] sm:p-8"
      >
        <span
          key={chosen}
          aria-hidden="true"
          className="hop absolute -top-7 right-7"
        >
          <Migo size={60} look={LOOKS[chosen]} />
        </span>
        <div aria-live={touched ? 'polite' : 'off'}>
          <p className="font-display text-2xl font-semibold text-[#1a1a18]">
            Amina Otieno
          </p>
          <div key={chosen} className="rise">
            <p className="font-bold text-[#8a3b1e]">{job.title}</p>
            <p className="mt-3">{job.summary}</p>
          </div>
          <p className="mt-4 mb-1 border-b border-[#e3dfd2] pb-1 font-bold text-[#1a1a18]">
            Accounts Assistant, Tumaini Traders
          </p>
          <ul ref={lines}>
            {job.order.map((key) => {
              const [before, words, after] = FACTS[key]
              return (
                <li
                  key={key}
                  data-fact={key}
                  className="relative py-1 pl-4 before:absolute before:top-3.5 before:left-0.5 before:size-[5px] before:rounded-full before:bg-[#b9b3a2]"
                >
                  {before}
                  {job.asked.includes(key) ? (
                    <mark className="pencil">{words}</mark>
                  ) : (
                    words
                  )}
                  {after}
                </li>
              )
            })}
          </ul>
        </div>
      </div>
      <p className="mt-3 min-h-11 px-1 text-[15px]">
        {job.gap} <span className="opacity-80">This is a made-up example.</span>
      </p>
    </div>
  )
}
