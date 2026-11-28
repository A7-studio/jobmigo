import { Link, createFileRoute } from '@tanstack/react-router'
import { FaqList } from '#/components/Faq'
import { LegalPage, Section, P } from '#/components/LegalPage'
import { PassPrices } from '#/components/PassPrices'
import { getSiteConfig } from '#/lib/site.functions'

const TITLE = 'Pricing | Jobmigo'
const DESCRIPTION =
  'Free to try. 30-day passes in Kenya shillings by M-Pesa, or 7, 30 and 90-day passes in US dollars by card. Nothing renews on its own.'

export const Route = createFileRoute('/pricing')({
  loader: () => getSiteConfig(),
  head: ({ loaderData }) => ({
    meta: [
      { title: TITLE },
      { name: 'description', content: DESCRIPTION },
      { property: 'og:title', content: TITLE },
      { property: 'og:description', content: DESCRIPTION },
    ],
    links: [
      { rel: 'canonical', href: `${loaderData?.publicUrl ?? ''}/pricing` },
    ],
  }),
  component: Pricing,
})

function Pricing() {
  const { contactEmail } = Route.useLoaderData()
  return (
    <LegalPage title="Pricing" contactEmail={contactEmail}>
      <P>
        Pay for the weeks you are searching. Passes, not subscriptions: nothing
        renews on its own, and nothing you made is deleted when a pass ends.
      </P>
      <PassPrices />
      <Link
        to="/try"
        className="inline-flex min-h-12 items-center self-start rounded-full bg-accent-strong px-6 text-base font-bold text-on-fill hover:bg-accent-strong-hover"
      >
        Try it free
      </Link>
      <Section title="Questions">
        <FaqList />
      </Section>
    </LegalPage>
  )
}
