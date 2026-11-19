import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getInvite } from '#/lib/referral-api'
import { useGuest } from '#/lib/useMe'

/** The person's invite link, and the deal: a friend's first pass adds days to both. */
export function InviteCard() {
  const guest = useGuest()
  const [copied, setCopied] = useState(false)
  const invite = useQuery({
    queryKey: ['invite'],
    queryFn: async () => {
      const result = await getInvite()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    enabled: guest === false,
    retry: false,
    staleTime: 60_000,
  })
  if (guest !== false) return null
  const data = invite.data

  return (
    <section
      aria-labelledby="invite-heading"
      className="rounded-2xl border border-border bg-surface p-5"
    >
      <h2
        id="invite-heading"
        className="font-display text-lg font-bold text-ink"
      >
        Invite a friend
      </h2>
      <p className="mt-1 text-sm text-muted">
        Share your link. When a friend who joins from it buys their first pass,
        you both get {data?.days ?? 7} extra days.
      </p>
      {data ? (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              readOnly
              value={data.link}
              aria-label="Your invite link"
              onFocus={(e) => e.currentTarget.select()}
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-surface-muted px-3 text-sm text-ink"
            />
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard
                  .writeText(data.link)
                  .then(() => setCopied(true))
                  .catch(() => setCopied(false))
              }}
              className="min-h-11 rounded-full bg-accent-strong px-4 text-sm font-bold text-on-fill hover:bg-accent-strong-hover"
            >
              {copied ? 'Copied' : 'Copy link'}
            </button>
          </div>
          <p role="status" className="mt-2 text-[13px] text-faint">
            {data.joined === 0
              ? 'No one has joined from your link yet.'
              : `${data.joined} joined from your link, ${data.rewarded} bought a pass.`}
          </p>
        </>
      ) : invite.isError ? (
        <p className="mt-3 text-sm text-bad-ink">
          We could not load your link. Try again later.
        </p>
      ) : (
        <div className="mt-3 h-11 animate-pulse rounded-lg bg-surface-sunken" />
      )}
    </section>
  )
}
