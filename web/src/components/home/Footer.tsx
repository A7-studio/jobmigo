import { Link } from '@tanstack/react-router'
import { Wordmark } from '#/components/Migo'

export function Footer({ contactEmail }: { contactEmail: string }) {
  return (
    <footer className="mx-auto flex w-full max-w-[1160px] flex-wrap items-center justify-between gap-4 px-4 pt-8 pb-28 text-sm text-muted sm:px-6 lg:pb-10">
      <div className="flex flex-col gap-1">
        <Wordmark />
        <span>A product of A7Studio</span>
        <span className="max-w-md">
          Jobmigo does not guarantee interviews or jobs. Employers make hiring
          decisions.
        </span>
      </div>
      <nav aria-label="Footer" className="flex flex-wrap gap-x-6">
        {(
          [
            ['/open-jobs', 'Open jobs'],
            ['/pricing', 'Pricing'],
            ['/terms', 'Terms'],
            ['/refunds', 'Refunds'],
            ['/privacy', 'Privacy'],
          ] as const
        ).map(([to, label]) => (
          <Link
            key={to}
            to={to}
            className="inline-flex min-h-11 items-center font-bold text-accent-strong hover:underline"
          >
            {label}
          </Link>
        ))}
        {contactEmail && (
          <a
            href={`mailto:${contactEmail}`}
            className="inline-flex min-h-11 items-center font-bold text-accent-strong hover:underline"
          >
            Contact
          </a>
        )}
      </nav>
    </footer>
  )
}
