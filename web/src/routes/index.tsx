import { createFileRoute } from '@tanstack/react-router'
import { Footer } from '#/components/home/Footer'
import { Honest } from '#/components/home/Honest'
import { Hero } from '#/components/home/Hero'
import { HowItWorks } from '#/components/home/HowItWorks'
import { Nav } from '#/components/home/Nav'
import { Discover, Evaluate, Prepare } from '#/components/home/Sections'
import { FinalCall, FreeToStart } from '#/components/home/Start'
import { getSiteConfig } from '#/lib/site.functions'

const TITLE = 'Jobmigo: find jobs you fit and apply with a CV for each one'
const DESCRIPTION =
  'Jobmigo finds jobs that match your experience in Kenya, across Africa and remote, shows honestly how well you fit, and writes a CV and cover letter for each one from facts you confirmed. Free to try, no account needed. It does not guarantee interviews or jobs.'

export const Route = createFileRoute('/')({
  loader: () => getSiteConfig(),
  head: ({ loaderData }) => {
    const url = loaderData?.publicUrl ?? ''
    const image = `${url}/og.png`
    return {
      meta: [
        { title: TITLE },
        { name: 'description', content: DESCRIPTION },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'Jobmigo' },
        { property: 'og:title', content: TITLE },
        { property: 'og:description', content: DESCRIPTION },
        { property: 'og:url', content: url },
        { property: 'og:image', content: image },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: TITLE },
        { name: 'twitter:description', content: DESCRIPTION },
        { name: 'twitter:image', content: image },
      ],
      links: [
        { rel: 'canonical', href: url },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      ],
    }
  },
  component: Home,
})

function Home() {
  const { contactEmail } = Route.useLoaderData()
  return (
    <div id="top" className="mx-auto max-w-[1200px] px-4 sm:px-6">
      <Nav />
      <main>
        <Hero />
        <HowItWorks />
        <Discover />
        <Evaluate />
        <Prepare />
        <FreeToStart />
        <Honest />
        <FinalCall />
      </main>
      <Footer contactEmail={contactEmail} />
    </div>
  )
}
