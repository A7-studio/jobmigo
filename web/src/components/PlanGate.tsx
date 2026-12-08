import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { BTN_GHOST, BTN_PRIMARY } from '#/components/cv/parts'
import { GATES, onPlanGate } from '#/lib/plan-gate'
import type { Gate } from '#/lib/plan-gate'

/** The one dialog for "your plan stops you here", mounted once for the whole app. */
export function PlanGate() {
  const [gate, setGate] = useState<Gate | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => onPlanGate(setGate), [])
  useEffect(() => {
    if (gate && !dialog.current?.open) dialog.current?.showModal()
  }, [gate])

  if (!gate) return null
  const copy = GATES[gate]
  return (
    <dialog
      ref={dialog}
      aria-labelledby="plan-gate-title"
      aria-describedby="plan-gate-body"
      onClose={() => setGate(null)}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-6 text-ink backdrop:bg-black/50"
    >
      <h2 id="plan-gate-title" className="font-display text-xl font-bold">
        {copy.title}
      </h2>
      <p id="plan-gate-body" className="mt-2 text-sm text-muted">
        {copy.body}
      </p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className={BTN_GHOST}
          onClick={() => dialog.current?.close()}
        >
          Not now
        </button>
        <Link
          to={copy.to}
          className={BTN_PRIMARY}
          onClick={() => dialog.current?.close()}
        >
          {copy.action}
        </Link>
      </div>
    </dialog>
  )
}
