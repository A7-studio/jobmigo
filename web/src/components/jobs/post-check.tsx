import type { ReactNode } from 'react'
import { BTN, BTN_PRIMARY } from '#/components/cv/parts'

export const POST_ASK = 'Did the job post open?'
export const POST_GONE = 'This job post is gone'
export const GONE_WORDS =
  'Its link does not open a job post any more, so there is nothing to apply to and no CV to download.'

/** For the job page: why there is no download, and the way on. */
export function PostGone({ onAgain }: { onAgain: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p className="text-sm font-bold text-ink">{POST_GONE}</p>
      <p className="text-sm text-body">{GONE_WORDS}</p>
      <button type="button" className={BTN} onClick={onAgain}>
        Check again
      </button>
    </div>
  )
}

/** Asked when we cannot see the post ourselves. Only a yes gives the CV. */
export function PostOpened({
  busy = false,
  children,
  onAnswer,
}: {
  busy?: boolean
  children?: ReactNode
  onAnswer: (yes: boolean) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-bold text-ink">{POST_ASK}</p>
      {children}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={BTN_PRIMARY}
          disabled={busy}
          onClick={() => onAnswer(true)}
        >
          Yes, it opened
        </button>
        <button
          type="button"
          className={BTN}
          disabled={busy}
          onClick={() => onAnswer(false)}
        >
          No
        </button>
      </div>
    </div>
  )
}
