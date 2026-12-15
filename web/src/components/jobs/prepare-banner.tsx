import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Migo } from '#/components/Migo'
import { BTN_PRIMARY, Problem } from '#/components/cv/parts'
import { IconButton } from '#/components/ui/icon-button'
import type { Preparation } from '#/lib/prepare-api'
import { loaderSteps, prepareCopy, verdictAdvice } from '#/lib/prepare-view'

/** Where to come back to after paying for a pass, kept for this browser tab only. */
export const AFTER_PAY_KEY = 'jobmigo:after-pay'

function rememberJob() {
  try {
    sessionStorage.setItem(AFTER_PAY_KEY, window.location.pathname)
  } catch {
    // Private windows can refuse storage: paying still works, only the way back is lost.
  }
}

const CARD =
  'flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5'

/** The steps of the work in progress, ticking off as they finish. */
function Loader({ step }: { step: Preparation['step'] }) {
  return (
    <div className={CARD} role="status" aria-live="polite">
      <div className="flex items-center gap-3">
        <Migo size={40} />
        <div>
          <h2 className="font-display text-lg font-bold text-ink">
            Getting this ready for you
          </h2>
          <p className="text-sm text-muted">
            About two minutes. You can leave this page. We will tell you when it
            is done.
          </p>
        </div>
      </div>
      <ol className="flex flex-col gap-2">
        {loaderSteps(step).map((s) => (
          <li key={s.label} className="flex items-center gap-3 text-sm">
            <span
              aria-hidden="true"
              className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
                s.state === 'done'
                  ? 'bg-good-bg text-good-ink'
                  : s.state === 'active'
                    ? 'border-2 border-accent-strong border-t-transparent motion-safe:animate-spin'
                    : 'border border-border-strong text-faint'
              }`}
            >
              {s.state === 'done' ? '✓' : ''}
            </span>
            <span
              className={
                s.state === 'todo'
                  ? 'text-faint'
                  : s.state === 'active'
                    ? 'font-bold text-ink'
                    : 'text-muted'
              }
            >
              {s.label}
              <span className="sr-only">
                {s.state === 'done'
                  ? ' (done)'
                  : s.state === 'active'
                    ? ' (in progress)'
                    : ' (next)'}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/**
 * What the person sees first on a job: the work being done for them, or the one decision
 * that is theirs. It never shows a blank page and never asks them to find a button.
 */
export function PrepareBanner({
  preparation,
  idle,
  startCode,
  onStart,
  onAnyway,
  onSkip,
  skipping,
  busy,
  track = null,
  allowance = null,
  upgrade = false,
}: {
  preparation: Preparation | null
  /** Nothing has been started and nothing will start by itself: offer it. */
  idle: boolean
  startCode: string | null
  onStart: () => void
  onAnyway: () => void
  onSkip: () => void
  skipping: boolean
  /** A start is on its way: the buttons wait. */
  busy: boolean
  /** Which track the page uses, with a way to change it. */
  track?: ReactNode
  /** What starting uses from the allowance, and what is left. */
  allowance?: string | null
  /** The allowance is used up: the button leads to the passes instead. */
  upgrade?: boolean
}) {
  if (startCode !== null && preparation === null) {
    const copy = prepareCopy(startCode)
    return (
      <Problem title={copy.title} body={copy.body}>
        {copy.action === 'profile' ? (
          <Link to="/profile" className={BTN_PRIMARY}>
            Go to your profile
          </Link>
        ) : (
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy}
            onClick={onStart}
          >
            Try again
          </button>
        )}
      </Problem>
    )
  }

  if (preparation === null && idle) {
    return (
      <div className={CARD}>
        <h2 className="font-display text-lg font-bold text-ink">
          Your CV and cover letter for this job
        </h2>
        <p className="text-sm text-muted">
          We check how well you fit first. If it is a fit, we write both from
          the facts you confirmed.
        </p>
        {track}
        {upgrade ? (
          <Link
            to="/billing"
            onClick={rememberJob}
            className={BTN_PRIMARY + ' self-start'}
          >
            Upgrade to write this CV
          </Link>
        ) : (
          <button
            type="button"
            className={BTN_PRIMARY + ' self-start'}
            disabled={busy}
            onClick={onStart}
          >
            Get my CV and letter ready
          </button>
        )}
        {allowance && (
          <p
            className={`text-xs ${upgrade ? 'font-bold text-bad-ink' : 'text-muted'}`}
          >
            {upgrade
              ? 'You have used your CVs or fit checks. A pass gives more, and you come back here after paying.'
              : allowance}
          </p>
        )}
      </div>
    )
  }

  if (preparation === null || preparation.status === 'running') {
    return <Loader step={preparation?.step ?? 'fit'} />
  }

  if (preparation.status === 'needs_decision') {
    const advice = verdictAdvice(preparation.band)
    return (
      <div className={CARD}>
        <h2 className="font-display text-lg font-bold text-ink">
          {advice.title}
        </h2>
        <p className="text-sm text-muted">{advice.body}</p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy}
            onClick={onAnyway}
          >
            Prepare my application anyway
          </button>
          <IconButton
            icon="x"
            label="This job is not for me"
            tip={skipping ? 'Removing…' : 'Not for me'}
            showLabel
            disabled={skipping || busy}
            onClick={onSkip}
          />
        </div>
      </div>
    )
  }

  if (preparation.status === 'needs_profile') {
    return (
      <div className={CARD}>
        <h2 className="font-display text-lg font-bold text-ink">
          One thing first: confirm your profile
        </h2>
        <p className="text-sm text-muted">
          We only write from facts you have confirmed, so we need a few before
          we can check this job or write your application.
        </p>
        <Link to="/profile" className={BTN_PRIMARY + ' self-start'}>
          Review my profile
        </Link>
      </div>
    )
  }

  if (preparation.status === 'failed') {
    const copy = prepareCopy(preparation.code)
    return (
      <Problem title={copy.title} body={copy.body}>
        {copy.action === 'profile' ? (
          <Link to="/profile" className={BTN_PRIMARY}>
            Go to your profile
          </Link>
        ) : copy.action === 'retry' ? (
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy}
            onClick={onStart}
          >
            Try again
          </button>
        ) : null}
      </Problem>
    )
  }

  return (
    <div className={`${CARD} flex-row items-center`}>
      <Migo size={44} joy />
      <div>
        <h2 className="font-display text-lg font-bold text-ink">
          Ready for you to review
        </h2>
        <p className="text-sm text-muted">
          Check the lines marked for you, then download and apply.
        </p>
      </div>
    </div>
  )
}
