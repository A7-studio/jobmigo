import { useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { LINK_BUTTON, MessagePage } from '#/components/MessagePage'
import { NOINDEX } from '#/lib/seo'
import { unsubscribeEmailFn } from '#/lib/email-prefs.functions'

export const Route = createFileRoute('/email/unsubscribe')({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === 'string' ? search.token : '',
  }),
  head: () => ({ meta: [{ title: 'Unsubscribe | Jobmigo' }, NOINDEX] }),
  component: Unsubscribe,
})

type State = 'idle' | 'working' | 'done' | 'invalid' | 'failed'

const WHAT: Partial<Record<string, string>> = {
  digest: 'the daily jobs email',
  news: 'tips and news emails',
}

/** A button, not an automatic switch-off, so a link checker opening the page changes nothing. */
function Unsubscribe() {
  const { token } = Route.useSearch()
  const what = WHAT[token.split('.')[1] ?? ''] ?? null
  const [state, setState] = useState<State>(token && what ? 'idle' : 'invalid')

  async function onClick() {
    setState('working')
    try {
      const result = await unsubscribeEmailFn({ data: { token } })
      setState(result === 'done' ? 'done' : 'invalid')
    } catch {
      setState('failed')
    }
  }

  if (state === 'done') {
    return (
      <MessagePage title="You are unsubscribed">
        <p>
          We will not send you {what} again. Receipts and pass reminders still
          come. You can switch it back on in Me, under Emails.
        </p>
        <Link to="/" className={LINK_BUTTON}>
          Back to Jobmigo
        </Link>
      </MessagePage>
    )
  }
  if (state === 'invalid') {
    return (
      <MessagePage title="This link does not work">
        <p>
          It may be incomplete. You can switch emails off in Me, under Emails.
        </p>
        <Link to="/me" search={{ open: 'email' }} className={LINK_BUTTON}>
          Open Emails
        </Link>
      </MessagePage>
    )
  }
  return (
    <MessagePage title={`Stop ${what ?? 'these emails'}?`}>
      <p>Receipts and pass reminders still come.</p>
      {state === 'failed' && (
        <p className="font-semibold text-alert">
          Something went wrong. Please try again.
        </p>
      )}
      <button
        type="button"
        onClick={() => void onClick()}
        disabled={state === 'working'}
        className="min-h-11 rounded-full bg-accent-strong px-5 font-bold text-on-fill hover:bg-accent-strong-hover disabled:opacity-70"
      >
        {state === 'working' ? 'Unsubscribing…' : 'Unsubscribe'}
      </button>
    </MessagePage>
  )
}
