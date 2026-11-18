import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'

/** The links every public page ends with, so a person can reach any policy from any page. */
export function PolicyLinks({ contactEmail }: { contactEmail: string }) {
  const link =
    'inline-flex min-h-11 items-center font-bold text-accent-strong hover:underline'
  return (
    <nav
      aria-label="Policies"
      className="flex flex-wrap gap-x-6 border-t border-border pt-4 text-sm"
    >
      <Link to="/pricing" className={link}>
        Pricing
      </Link>
      <Link to="/terms" className={link}>
        Terms
      </Link>
      <Link to="/refunds" className={link}>
        Refunds
      </Link>
      <Link to="/privacy" className={link}>
        Privacy
      </Link>
      {contactEmail ? (
        <a href={`mailto:${contactEmail}`} className={link}>
          Contact
        </a>
      ) : null}
    </nav>
  )
}

/** A plain reading page: the wordmark, a title, the text, and the other policies. */
export function LegalPage({
  title,
  updated,
  contactEmail,
  children,
}: {
  title: string
  updated?: string
  contactEmail: string
  children: ReactNode
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-10">
      <Link to="/" className="font-display text-2xl font-semibold text-ink">
        job<span className="text-accent-strong">migo</span>
      </Link>
      <div>
        <h1 className="text-3xl font-bold">{title}</h1>
        {updated ? (
          <p className="mt-1 text-sm text-muted">Last updated {updated}</p>
        ) : null}
      </div>
      {children}
      <PolicyLinks contactEmail={contactEmail} />
    </main>
  )
}

export function Section({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  )
}

export const P = ({ children }: { children: ReactNode }) => (
  <p className="text-body">{children}</p>
)

export function Contact({ email, lead }: { email: string; lead: string }) {
  return (
    <P>
      {lead}{' '}
      {email ? (
        <a
          href={`mailto:${email}`}
          className="font-bold text-accent-strong underline"
        >
          {email}
        </a>
      ) : (
        'Reply to any email we sent you.'
      )}
    </P>
  )
}
