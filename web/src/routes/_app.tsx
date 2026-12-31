import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useLocation,
} from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { Celebration } from '#/components/Celebration'
import { GuestBanner } from '#/components/GuestBanner'
import { TodayCount } from '#/components/NextSteps'
import { InviteRef } from '#/components/InviteRef'
import { Notifications } from '#/components/Notifications'
import { PreparationWatcher } from '#/components/PreparationWatcher'
import { getSession } from '#/lib/auth.functions'
import { NAV_ITEMS, isPlace } from '#/lib/app-nav'
import { NOINDEX } from '#/lib/seo'
import { CelebrationProvider } from '#/lib/celebrations'
import { NotificationsProvider } from '#/lib/notifications'

export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ location }) => {
    const session = await getSession()
    // Come back to the page that was asked for, such as a pass picked on Pricing.
    if (!session) {
      throw redirect({ to: '/sign-in', search: { next: location.href } })
    }
    return { user: session.user }
  },
  head: () => ({ meta: [NOINDEX] }),
  component: AppShell,
  errorComponent: RouteError,
})

// Each place: a row in the sidebar, a tab in the bottom bar on phones.
const NAV_ITEM =
  'relative flex min-h-11 items-center gap-3 rounded-md px-3 font-bold max-md:min-h-14 max-md:flex-1 max-md:flex-col max-md:justify-center max-md:gap-0.5 max-md:px-1 max-md:text-xs'

const ICONS: Record<(typeof NAV_ITEMS)[number]['label'], React.ReactNode> = {
  Today: (
    <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
  ),
  'Find jobs': (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </>
  ),
  'My jobs': (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
    </>
  ),
  Me: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
}

function NavIcon({ label }: { label: keyof typeof ICONS }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[label]}
    </svg>
  )
}

function AppShell() {
  const { user } = Route.useRouteContext()
  const path = useLocation({ select: (l) => l.pathname })

  return (
    <NotificationsProvider>
      <CelebrationProvider>
        <div
          id="app-shell"
          className="min-h-screen overflow-x-clip md:flex md:h-screen md:overflow-hidden"
        >
          <aside className="flex items-center justify-between gap-4 border-b border-border bg-surface p-4 md:w-64 md:shrink-0 md:flex-col md:items-stretch md:justify-start md:border-r md:border-b-0">
            <p className="font-display text-2xl font-semibold text-ink">
              Jobmigo
            </p>
            <nav
              aria-label="Main"
              className="flex flex-col gap-1 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40 max-md:flex-row max-md:border-t max-md:border-border max-md:bg-surface max-md:px-2 max-md:pt-1.5 max-md:pb-[calc(0.375rem+env(safe-area-inset-bottom))]"
            >
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={isPlace(item.to, path) ? 'page' : undefined}
                  className={`${NAV_ITEM} ${
                    isPlace(item.to, path)
                      ? 'bg-accent-soft text-accent-soft-ink'
                      : 'text-ink hover:bg-surface-muted'
                  }`}
                >
                  <NavIcon label={item.label} />
                  {item.label}
                  {item.to === '/today' ? <TodayCount /> : null}
                </Link>
              ))}
            </nav>
            {user.isAnonymous === true ? (
              // A guest who leaves loses their work, so offer to keep it.
              <Link
                to="/sign-up"
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-strong bg-surface px-3 font-bold text-ink hover:bg-surface-muted md:mt-auto"
              >
                Save my work
              </Link>
            ) : null}
          </aside>
          <main className="min-w-0 flex-1 p-4 max-md:pb-24 md:overflow-y-auto md:p-8">
            <GuestBanner />
            <Outlet />
          </main>
          <PreparationWatcher />
          <InviteRef claim={user.isAnonymous !== true} />
          <Notifications />
          <Celebration />
        </div>
      </CelebrationProvider>
    </NotificationsProvider>
  )
}

function RouteError({ error, reset }: ErrorComponentProps) {
  return (
    <div
      role="alert"
      className="m-4 rounded-xl border border-border bg-surface p-6"
    >
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="mt-1 text-muted">
        {error instanceof Error && error.message
          ? error.message
          : 'An unexpected error occurred.'}
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-4 min-h-11 rounded-full bg-accent-strong px-4 font-bold text-on-fill hover:bg-accent-strong-hover"
      >
        Try again
      </button>
    </div>
  )
}
