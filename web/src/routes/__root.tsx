import { useEffect, useRef } from 'react'
import {
  HeadContent,
  Scripts,
  createRootRouteWithContext,
  useRouterState,
} from '@tanstack/react-router'
import type { QueryClient } from '@tanstack/react-query'
import { PostHogProvider, usePostHog } from '@posthog/react'
import { useMe } from '#/lib/useMe'

import { BrowserAlerts } from '#/components/BrowserAlerts'
import { InviteRef } from '#/components/InviteRef'
import { PlanGate } from '#/components/PlanGate'
import { DEFAULT_DESCRIPTION, SITE_NAME, THEME_COLOR } from '#/lib/seo'
import { THEME_SCRIPT } from '#/lib/theme'
import { NavProgress } from '#/components/RouteStatus'
import appCss from '../styles.css?url'

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  {
    head: () => ({
      meta: [
        {
          charSet: 'utf-8',
        },
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1',
        },
        {
          title: SITE_NAME,
        },
        { name: 'description', content: DEFAULT_DESCRIPTION },
        { name: 'theme-color', content: THEME_COLOR },
        { name: 'application-name', content: SITE_NAME },
        { name: 'apple-mobile-web-app-title', content: SITE_NAME },
        { property: 'og:site_name', content: SITE_NAME },
        { name: 'twitter:card', content: 'summary_large_image' },
      ],
      scripts: [{ children: THEME_SCRIPT }],
      links: [
        { rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        {
          rel: 'icon',
          type: 'image/png',
          sizes: '32x32',
          href: '/favicon-32x32.png',
        },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        {
          rel: 'preconnect',
          href: 'https://fonts.gstatic.com',
          crossOrigin: 'anonymous',
        },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&family=Nunito:wght@400;500;600;700;800&display=swap',
        },
        {
          rel: 'stylesheet',
          href: appCss,
        },
      ],
    }),
    shellComponent: RootDocument,
  },
)

const rawPosthogToken = import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN
const posthogToken =
  typeof rawPosthogToken === 'string' && rawPosthogToken.trim()
    ? rawPosthogToken.trim()
    : undefined
const posthogHost = import.meta.env.VITE_PUBLIC_POSTHOG_HOST

// Only raise the browser console error on the client in development when the token is unconfigured.
if (typeof window !== 'undefined' && !posthogToken && import.meta.env.DEV) {
  console.error(
    'VITE_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_PUBLIC_POSTHOG_PROJECT_TOKEN is configured',
  )
}

/**
 * Tells PostHog who the signed-in person is, once the app knows. The distinct id is the
 * app's own account id (the same one the server sends events under), never the email.
 * Email and name go on the person, not on events. Sign-out resets in `useSignOut`.
 * Renders nothing.
 */
function PostHogIdentify() {
  const posthog = usePostHog()
  const me = useMe()
  // Re-render on navigation so a sign-in that cleared the cache is picked up.
  useRouterState({ select: (state) => state.location.pathname })
  const identified = useRef<string | null>(null)
  const person = me.data?.ok ? me.data.me : null

  useEffect(() => {
    if (!posthog.__loaded) return
    if (!person?.id) {
      identified.current = null
      return
    }
    if (identified.current === person.id) return
    // Switching straight from one account to another starts clean first.
    if (identified.current) posthog.reset()
    identified.current = person.id
    if (posthog.get_distinct_id() === person.id) return
    posthog.identify(
      person.id,
      person.guest
        ? { guest: true }
        : {
            email: person.email,
            name: person.displayName ?? undefined,
            guest: false,
          },
    )
  }, [posthog, person?.id, person?.guest, person?.email, person?.displayName])

  return null
}

function RootDocument({ children }: { children: React.ReactNode }) {
  const app = (
    <>
      <NavProgress />
      {children}
      <BrowserAlerts />
      <InviteRef />
      <PlanGate />
    </>
  )

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {/* Skip PostHogProvider when the project token is missing instead of passing an empty apiKey. */}
        {posthogToken ? (
          <PostHogProvider
            apiKey={posthogToken}
            options={{
              api_host: posthogHost || undefined,
              ui_host: posthogHost?.includes('eu.')
                ? 'https://eu.posthog.com'
                : 'https://us.posthog.com',
              defaults: '2026-08-30',
              capture_exceptions: true,
              debug: import.meta.env.DEV,
              // Adds X-POSTHOG-SESSION-ID / X-POSTHOG-DISTINCT-ID to same-origin
              // requests so server-side events join the same session.
              tracing_headers:
                typeof window !== 'undefined' ? [window.location.hostname] : [],
            }}
          >
            <PostHogIdentify />
            {app}
          </PostHogProvider>
        ) : (
          app
        )}
        <Scripts />
      </body>
    </html>
  )
}
