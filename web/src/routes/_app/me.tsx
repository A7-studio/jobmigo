import { useEffect, useRef, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ApplicationDetailsCard } from '#/components/ApplicationDetailsCard'
import { EmailPrefsCard } from '#/components/EmailPrefsCard'
import { ExtensionCard } from '#/components/ExtensionCard'
import { InviteCard } from '#/components/InviteCard'
import { useDark } from '#/components/ThemeToggle'
import { WhatsappCard } from '#/components/WhatsappCard'
import { YourData } from '#/components/YourData'
import { BTN } from '#/components/cv/parts'
import { BIG } from '#/components/discovery/ask'
import { WantsDialog } from '#/components/discovery/wants-dialog'
import { Group, ROW, RowText } from '#/components/me/row'
import { adminPagesFor } from '#/lib/admin-pages'
import { getDiscovery, runDiscovery } from '#/lib/discovery-api'
import { getEmailPrefsFn } from '#/lib/email-prefs.functions'
import { getBrowsers, getDetails } from '#/lib/extension-api'
import { wantedPlaces, wantedRoles } from '#/lib/find'
import { answersNote, cvNote, opens, passLine } from '#/lib/me-view'
import type { Opens } from '#/lib/me-view'
import { getProfile } from '#/lib/profile-api'
import { listTracks } from '#/lib/tracks-api'
import { getUsage } from '#/lib/usage-api'
import { useMe } from '#/lib/useMe'
import { useSignOut } from '#/lib/use-sign-out'
import { value } from '#/lib/use-today'
import { useWho } from '#/lib/use-who'
import { getWhatsapp } from '#/lib/whatsapp-api'

export const Route = createFileRoute('/_app/me')({
  head: () => ({ meta: [{ title: 'Me | Jobmigo' }] }),
  // `open`: the line that was pressed, so Back returns to the list.
  validateSearch: (search: Record<string, unknown>): { open?: Opens } => {
    const open = opens(search.open, false)
    return open ? { open } : {}
  },
  component: Me,
})

const TITLE: Record<Opens, string> = {
  answers: 'Answers for forms',
  email: 'Emails',
  whatsapp: 'WhatsApp job alerts',
  fill: 'Fill in forms for me',
  invite: 'Invite a friend',
  data: 'Your data',
}
const CARD: Record<Opens, () => React.ReactNode> = {
  answers: ApplicationDetailsCard,
  email: EmailPrefsCard,
  whatsapp: WhatsappCard,
  fill: ExtensionCard,
  invite: InviteCard,
  data: YourData,
}

function Me() {
  const { user } = Route.useRouteContext()
  const guest = user.isAnonymous === true
  const open = opens(Route.useSearch().open, guest)
  return open ? (
    <Opened key={open} open={open} />
  ) : (
    <Lines guest={guest} name={user.name} email={user.email} />
  )
}

/** One line, opened: only what it is about, and the way back. */
function Opened({ open }: { open: Opens }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  const Card = CARD[open]
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <Link to="/me" className={`${BTN} self-start`}>
        Back to Me
      </Link>
      <h1 ref={heading} tabIndex={-1} className="sr-only">
        {TITLE[open]}
      </h1>
      <Card />
    </div>
  )
}

/** Everything about the person as one list. Each line says where it stands today. */
function Lines({
  guest,
  name,
  email,
}: {
  guest: boolean
  name: string
  email: string
}) {
  const navigate = useNavigate()
  const signOut = useSignOut()
  const [dark, setDark] = useDark()
  const [wanting, setWanting] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const me = useMe()
  const who = useWho()
  const mine = !guest

  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: () => value(getProfile()),
    retry: false,
  })
  const tracks = useQuery({
    queryKey: ['tracks'],
    enabled: mine,
    queryFn: () => value(listTracks()),
    retry: false,
  })
  const overview = useQuery({
    queryKey: ['discovery'],
    enabled: mine,
    queryFn: () => value(getDiscovery()),
    retry: false,
  })
  const details = useQuery({
    queryKey: ['application-details'],
    queryFn: () => value(getDetails()),
    retry: false,
  })
  const usage = useQuery({
    queryKey: ['usage'],
    queryFn: () => value(getUsage()),
    retry: false,
    staleTime: 15_000,
  })
  const emails = useQuery({
    queryKey: ['email-prefs'],
    enabled: mine,
    queryFn: () => getEmailPrefsFn(),
    retry: false,
  })
  const whatsapp = useQuery({
    queryKey: ['whatsapp'],
    enabled: mine,
    queryFn: () => value(getWhatsapp()),
    retry: false,
  })
  const browsers = useQuery({
    queryKey: ['extension-browsers'],
    enabled: mine,
    queryFn: async () => (await value(getBrowsers())).browsers,
    retry: false,
  })

  const wanted = (tracks.data ?? []).filter(
    (t) => t.preferences.targetRoles.length > 0,
  )
  const pass = usage.data ? passLine(usage.data) : null
  const staff = me.data?.ok ? adminPagesFor(me.data.me) : []
  const noCv = profile.error?.message === 'not_found'

  const line = (open: Opens, about?: string, note?: string) => (
    <li>
      <Link to="/me" search={{ open }} className={ROW}>
        <RowText title={TITLE[open]} about={about} note={note} />
      </Link>
    </li>
  )
  const wants = (
    <RowText
      title="Jobs you want"
      about={
        wanted.length > 0
          ? wantedRoles(wanted)
          : tracks.data
            ? 'Tell us the kind of work and the place'
            : undefined
      }
      note={
        wanted.length > 0
          ? wantedPlaces(wanted, overview.data?.country ?? '')
          : tracks.data
            ? 'Set up'
            : undefined
      }
    />
  )

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <header>
        <h1 className="font-display text-[28px] leading-tight font-bold break-words text-ink">
          {guest ? 'You are a guest' : name || who.name || 'Me'}
        </h1>
        {guest ? (
          <>
            <p className="mt-1 text-ink">
              Your CV and jobs are kept for a day. A free account keeps them,
              and finds jobs for you every day.
            </p>
            <Link to="/sign-up" className={`${BIG} mt-4`}>
              Create a free account
            </Link>
          </>
        ) : (
          <p className="text-sm break-words text-muted">{email}</p>
        )}
      </header>

      <Group title="What we use to apply for you">
        <li>
          <Link to={noCv ? '/onboarding' : '/profile'} className={ROW}>
            <RowText
              title="Your CV"
              about={
                noCv
                  ? 'Everything starts with it'
                  : (profile.data?.headline ?? undefined)
              }
              note={
                noCv
                  ? 'Add it'
                  : profile.data
                    ? cvNote(profile.data)
                    : undefined
              }
            />
          </Link>
        </li>
        {guest ? null : (
          <li>
            {wanted.length > 0 ? (
              <button
                type="button"
                className={ROW}
                onClick={() => setWanting(true)}
              >
                {wants}
              </button>
            ) : (
              <Link to="/find" className={ROW}>
                {wants}
              </Link>
            )}
          </li>
        )}
        {line(
          'answers',
          'Phone, start date, pay, LinkedIn',
          details.data ? answersNote(details.data) : undefined,
        )}
      </Group>

      <Group title="Your account">
        <li>
          <Link to="/billing" className={ROW}>
            <RowText title="Your pass" about={pass?.left} note={pass?.note} />
          </Link>
        </li>
        {guest ? null : (
          <>
            {line(
              'email',
              'New jobs every morning',
              emails.data ? (emails.data.digest ? 'On' : 'Off') : undefined,
            )}
            {whatsapp.data?.available
              ? line(
                  'whatsapp',
                  'One message when there are new jobs',
                  whatsapp.data.status === 'verified' ? 'On' : 'Off',
                )
              : null}
            {line(
              'fill',
              'On a computer, in Chrome',
              browsers.data
                ? browsers.data.length > 0
                  ? 'Connected'
                  : 'Set up'
                : undefined,
            )}
            {line('invite', 'You both get extra days when they buy a pass')}
          </>
        )}
        <li>
          <button
            type="button"
            role="switch"
            aria-checked={dark}
            className={ROW}
            onClick={() => setDark(!dark)}
          >
            <RowText title="Dark mode" note={dark ? 'On' : 'Off'} />
          </button>
        </li>
        <li>
          <Link to="/support" className={ROW}>
            <RowText title="Get help" about="Write to us" />
          </Link>
        </li>
        {line('data', 'Download it or delete it')}
        {guest ? null : (
          <li>
            <button
              type="button"
              className={ROW}
              disabled={leaving}
              onClick={() => {
                setLeaving(true)
                void signOut().catch(() => setLeaving(false))
              }}
            >
              <RowText title={leaving ? 'Signing out…' : 'Sign out'} />
            </button>
          </li>
        )}
      </Group>

      {staff.length > 0 ? (
        <Group title="For staff">
          <li>
            <Link to="/admin" className={ROW}>
              <RowText
                title="Admin"
                about="People, passes, support and numbers"
              />
            </Link>
          </li>
        </Group>
      ) : null}

      {wanting ? (
        <WantsDialog
          tracks={wanted}
          overview={overview.data}
          onSaved={() => {
            // The search runs on the server; Find jobs shows it and what it finds.
            void runDiscovery()
            void navigate({ to: '/find' })
          }}
          onClose={() => setWanting(false)}
        />
      ) : null}
    </div>
  )
}
